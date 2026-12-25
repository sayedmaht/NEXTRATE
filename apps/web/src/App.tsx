import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import {
  DEFAULT_CRYPTO_PAIRS,
  type Candle,
  type CrowdOdd,
  type DeskMode,
  type DeskReport,
  type FiatRates,
  type PriceAlert,
  type SavedReportRow,
  type Ticker,
  type Timeframe,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  ArrowLeftRight,
  Bookmark,
  Bot,
  CandlestickChart,
  Crown,
  LayoutDashboard,
  LogIn,
  LogOut,
  Search,
  TrendingUp,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BottomGlassNav, type NavTab } from './components/BottomGlassNav';
import { ConnectionBadge } from './components/ConnectionBadge';
import { CopilotDrawer } from './components/CopilotDrawer';
import { ProUpgradeModal } from './components/ProUpgradeModal';
import type { DeskStreamState } from './components/AiMarketDesk';
import {
  fetchCrowdOdds,
  fetchKlines,
  streamAiDesk,
} from './lib/apiClient';
import {
  canUseFeature,
  hasProOrAdminAccess,
  incrementGuestQuickScansToday,
} from './lib/entitlements';
import { convertUniversalAmount, fetchFiatRates } from './lib/fiatEngine';
import { computeQuantTelemetry } from './lib/quantEngine';
import {
  addToWatchlist,
  createPriceAlert,
  deletePriceAlert,
  fetchPriceAlerts,
  fetchSavedReports,
  fetchUserProfile,
  fetchWatchlist,
  getSupabaseClient,
  initSupabase,
  isSupabaseConfigured,
  removeFromWatchlist,
  saveDeskReportToCloud,
} from './lib/supabase';
import { marketStream, type ConnectionTelemetry } from './lib/wsManager';
import { ChartAiPage } from './pages/ChartAiPage';
import { ConvertPage } from './pages/ConvertPage';
import { DashboardPage } from './pages/DashboardPage';
import { MarketsPage } from './pages/MarketsPage';
import { WatchlistPage } from './pages/WatchlistPage';

const INITIAL_DESK_STATE: DeskStreamState = {
  running: false,
  activeAgent: null,
  statusLabel: '',
  quant: null,
  bull: null,
  bear: null,
  verdict: null,
  report: null,
  error: null,
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [activeSymbol, setActiveSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [globalSearch, setGlobalSearch] = useState('');

  // Converter state
  const [fromCode, setFromCode] = useState('BTC');
  const [toCode, setToCode] = useState('INR');

  // Live market state
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});
  const [connTelemetry, setConnTelemetry] = useState<ConnectionTelemetry>(
    marketStream.getTelemetry(),
  );
  const [fiatRates, setFiatRates] = useState<FiatRates | null>(null);
  const [fiatRefreshing, setFiatRefreshing] = useState(false);

  // Chart candles
  const [candles, setCandles] = useState<Candle[]>([]);
  const [latestCandle, setLatestCandle] = useState<Candle | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(false);

  // Crowd odds
  const [odds, setOdds] = useState<CrowdOdd[]>([]);
  const [oddsLoading, setOddsLoading] = useState(false);

  // AI Desk
  const [deskMode, setDeskMode] = useState<DeskMode>('quick');
  const [deskState, setDeskState] = useState<DeskStreamState>(INITIAL_DESK_STATE);
  const deskAbortRef = useRef<AbortController | null>(null);

  // Copilot + Modals
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [proModalOpen, setProModalOpen] = useState(false);

  // Supabase User + Cloud Data
  const [supabaseReady, setSupabaseReady] = useState(isSupabaseConfigured());
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReportRow[]>([]);
  const [savingReport, setSavingReport] = useState(false);
  const [savedReportSuccess, setSavedReportSuccess] = useState(false);

  // Lenis smooth scroll
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.0,
      smoothWheel: true,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // Start WebSocket manager
  useEffect(() => {
    marketStream.start();
    const unsubTickers = marketStream.subscribeTickers(setTickers);
    const unsubTelemetry = marketStream.subscribeTelemetry(setConnTelemetry);
    return () => {
      unsubTickers();
      unsubTelemetry();
      marketStream.stop();
    };
  }, []);

  // Fiat engine loader
  const refreshFiat = useCallback(async () => {
    setFiatRefreshing(true);
    try {
      const rates = await fetchFiatRates();
      setFiatRates(rates);
    } catch {
      // Keep previous rates if offline
    } finally {
      setFiatRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshFiat();
    const timer = setInterval(() => void refreshFiat(), 180_000);
    return () => clearInterval(timer);
  }, [refreshFiat]);

  // Candles loader + live candle subscription
  useEffect(() => {
    let cancelled = false;
    marketStream.setChartSubscription(activeSymbol, timeframe);
    setCandlesLoading(true);
    setLatestCandle(null);
    setDeskState(INITIAL_DESK_STATE);
    setSavedReportSuccess(false);

    void fetchKlines(activeSymbol, timeframe, 200)
      .then((res) => {
        if (cancelled) return;
        setCandles(res.candles);
        const last = res.candles[res.candles.length - 1];
        if (last) {
          marketStream.seedCandle(activeSymbol, timeframe, last);
        }
      })
      .catch(() => {
        if (!cancelled) setCandles([]);
      })
      .finally(() => {
        if (!cancelled) setCandlesLoading(false);
      });

    const unsubCandles = marketStream.subscribeCandles((sym, tf, candle) => {
      if (sym === activeSymbol && tf === timeframe) {
        setLatestCandle(candle);
        setCandles((prev) => {
          if (prev.length === 0) return [candle];
          const last = prev[prev.length - 1];
          if (last.time === candle.time) {
            return [...prev.slice(0, -1), candle];
          }
          if (candle.time > last.time) {
            return [...prev.slice(-199), candle];
          }
          return prev;
        });
      }
    });

    return () => {
      cancelled = true;
      unsubCandles();
    };
  }, [activeSymbol, timeframe]);

  // Crowd probability pulse loader
  useEffect(() => {
    let cancelled = false;
    const asset =
      activeTab === 'convert'
        ? fromCode
        : activeSymbol.replace(/USDT$/, '');
    setOddsLoading(true);

    void fetchCrowdOdds(asset).then((items) => {
      if (!cancelled) {
        setOdds(items);
        setOddsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeSymbol, fromCode, activeTab]);

  // Supabase Auth & Cloud state sync
  const syncCloudData = useCallback(
    async (uid: string, token?: string | null) => {
      const [prof, wl, al, rep] = await Promise.all([
        fetchUserProfile(uid, token),
        fetchWatchlist(uid),
        fetchPriceAlerts(uid),
        fetchSavedReports(uid),
      ]);
      setProfile(prof);
      setWatchlist(wl);
      setAlerts(al);
      setSavedReports(rep);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void initSupabase().then((sb) => {
      if (!active || !sb) return;
      setSupabaseReady(true);

      void sb.auth.getSession().then(({ data }) => {
        if (!active) return;
        const sess = data.session;
        setUserId(sess?.user.id ?? null);
        setUserEmail(sess?.user.email ?? null);
        setAccessToken(sess?.access_token ?? null);
        if (sess?.user.id) {
          void syncCloudData(sess.user.id, sess.access_token);
        }
      });

      const { data: listener } = sb.auth.onAuthStateChange((_event, sess) => {
        setUserId(sess?.user.id ?? null);
        setUserEmail(sess?.user.email ?? null);
        setAccessToken(sess?.access_token ?? null);
        if (sess?.user.id) {
          void syncCloudData(sess.user.id, sess.access_token);
        } else {
          setProfile(null);
          setWatchlist([]);
          setAlerts([]);
          setSavedReports([]);
        }
      });

      unsubscribe = () => listener.subscription.unsubscribe();
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [syncCloudData]);

  // Client-side deterministic QuantTelemetry
  const telemetry = useMemo(() => {
    if (candles.length === 0) return null;
    return computeQuantTelemetry(activeSymbol, timeframe, candles);
  }, [activeSymbol, timeframe, candles]);

  // Stream 4-Agent AI Desk
  const handleRunDesk = async () => {
    if (!telemetry) return;

    if (deskMode === 'quick') {
      const gate = canUseFeature(profile, 'quick_scan');
      if (!gate.allowed) {
        setProModalOpen(true);
        return;
      }
    } else {
      const gate = canUseFeature(profile, 'deep_desk');
      if (!gate.allowed) {
        setProModalOpen(true);
        return;
      }
    }

    deskAbortRef.current?.abort();
    const controller = new AbortController();
    deskAbortRef.current = controller;

    setSavedReportSuccess(false);
    setDeskState({
      ...INITIAL_DESK_STATE,
      running: true,
      statusLabel: 'Connecting to 4-Agent AI Market Desk…',
    });

    const livePrice = tickers[activeSymbol]?.price ?? telemetry.price;
    const change24h = tickers[activeSymbol]?.changePercent24h ?? 0;

    try {
      await streamAiDesk({
        request: {
          symbol: activeSymbol,
          timeframe,
          mode: deskMode,
          telemetry,
          spotPrice: livePrice > 0 ? livePrice : 1,
          change24hPercent: change24h,
        },
        accessToken,
        signal: controller.signal,
        onEvent: (ev) => {
          setDeskState((prev) => {
            switch (ev.event) {
              case 'agent_start':
                return {
                  ...prev,
                  activeAgent: ev.data.agent,
                  statusLabel: ev.data.label,
                };
              case 'agent_result':
                if (ev.data.agent === 'quant') {
                  return { ...prev, quant: ev.data };
                }
                if (ev.data.agent === 'bull') {
                  return { ...prev, bull: ev.data };
                }
                return { ...prev, bear: ev.data };
              case 'verdict':
                return { ...prev, verdict: ev.data };
              case 'done':
                return {
                  ...prev,
                  running: false,
                  activeAgent: null,
                  report: ev.data,
                };
              case 'error':
                return {
                  ...prev,
                  running: false,
                  activeAgent: null,
                  error: ev.data.message,
                };
            }
          });
        },
      });

      if (deskMode === 'quick') {
        if (!profile) {
          incrementGuestQuickScansToday();
        } else if (userId) {
          void fetchUserProfile(userId, accessToken).then(setProfile);
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setDeskState((prev) => ({
        ...prev,
        running: false,
        activeAgent: null,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to complete AI Market Desk scan.',
      }));
    }
  };

  const handleToggleWatchlist = async (symbol: string) => {
    if (!userId) {
      setAuthReason('Sign in to bookmark pairs to your Cloud Watchlist.');
      setAuthModalOpen(true);
      return;
    }
    const existing = watchlist.find((w) => w.symbol === symbol);
    if (existing) {
      const ok = await removeFromWatchlist(existing.id);
      if (ok) {
        setWatchlist((prev) => prev.filter((w) => w.id !== existing.id));
      }
    } else {
      const created = await addToWatchlist(userId, symbol, 'crypto');
      if (created) {
        setWatchlist((prev) => [...prev, created]);
      }
    }
  };

  const handleSaveReport = async (report: DeskReport) => {
    if (!userId) {
      setAuthReason('Sign in to save AI Market Desk reports to the cloud.');
      setAuthModalOpen(true);
      return;
    }
    if (!canUseFeature(profile, 'saved_reports').allowed) {
      setProModalOpen(true);
      return;
    }
    setSavingReport(true);
    try {
      const row = await saveDeskReportToCloud(userId, report);
      if (row) {
        setSavedReports((prev) => [row, ...prev]);
        setSavedReportSuccess(true);
      }
    } finally {
      setSavingReport(false);
    }
  };

  const fiatPairConversion = useMemo(() => {
    const { unitRate } = convertUniversalAmount({
      amount: 1,
      fromCode,
      toCode,
      tickers,
      fiatRates,
    });
    return unitRate ? { from: fromCode, to: toCode, rate: unitRate } : undefined;
  }, [fromCode, toCode, tickers, fiatRates]);

  const isPro = hasProOrAdminAccess(profile);

  const navItems: Array<{
    id: NavTab;
    label: string;
    badge?: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'convert', label: 'Converter', icon: ArrowLeftRight },
    { id: 'markets', label: 'Markets', badge: 'LIVE', icon: TrendingUp },
    { id: 'chart-ai', label: 'Chart & AI', icon: CandlestickChart },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
  ];

  return (
    <div className="min-h-screen bg-[#FFFDF7] pb-24 text-[#1A1A1A] lg:pb-10">
      <div className="flex min-h-screen">
        {/* Desktop Neubrutalist Sidebar (260px) */}
        <aside className="hidden w-[260px] shrink-0 border-r-[3px] border-[#1A1A1A] bg-[#FFFFFF] lg:flex lg:flex-col lg:justify-between">
          <div>
            <div className="border-b-[3px] border-[#1A1A1A] bg-[#FACC15] px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center border-2 border-[#1A1A1A] bg-[#3B82F6] text-lg font-bold text-white shadow-[3px_3px_0_#1A1A1A]">
                  ⚡
                </div>
                <div>
                  <div className="font-display text-base font-bold uppercase tracking-tight text-[#1A1A1A]">
                    NextRate AI
                  </div>
                  <div className="text-[11px] font-bold uppercase text-[#1A1A1A]/75">
                    Smart Currency v2.0
                  </div>
                </div>
              </div>
            </div>

            <nav className="space-y-1.5 p-4">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#7A7A7A]">
                Navigation
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex w-full items-center justify-between border-2 px-3.5 py-2.5 text-xs font-bold uppercase transition ${
                      active
                        ? 'border-[#1A1A1A] bg-[#3B82F6] text-white shadow-[3px_3px_0_#1A1A1A]'
                        : 'border-transparent text-[#1A1A1A] hover:border-[#1A1A1A] hover:bg-[#FFF8E7]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={`border border-[#1A1A1A] px-1.5 py-0.5 text-[9px] font-bold ${
                          active
                            ? 'bg-[#FACC15] text-[#1A1A1A]'
                            : 'bg-[#DCFCE7] text-[#15803D]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5 border-t-[3px] border-[#1A1A1A] bg-[#FFF8E7] p-4">
            {isPro ? (
              <div
                className={`border-2 border-[#1A1A1A] px-3 py-2 text-center text-xs font-bold uppercase shadow-[3px_3px_0_#1A1A1A] ${
                  profile?.is_admin
                    ? 'bg-[#84CC16] text-[#1A1A1A]'
                    : 'bg-[#FACC15] text-[#1A1A1A]'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5">
                  <Crown className="h-3.5 w-3.5" />
                  <span>
                    {profile?.is_admin ? 'Admin Access' : 'Pro Plan Active'}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] font-bold text-[#1A1A1A]/75">
                  Unlimited Deep AI & Alerts
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setProModalOpen(true)}
                className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FACC15] py-2.5 text-xs font-bold uppercase text-[#1A1A1A]"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>Upgrade to Pro</span>
              </button>
            )}

            {userId ? (
              <button
                type="button"
                onClick={() => void getSupabaseClient()?.auth.signOut()}
                className="neu-btn flex w-full items-center justify-between bg-[#FFFFFF] px-3 py-2 text-[11px] font-bold text-[#1A1A1A]"
              >
                <span className="truncate">{userEmail ?? 'Signed In'}</span>
                <LogOut className="h-3.5 w-3.5 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthReason(undefined);
                  setAuthModalOpen(true);
                }}
                className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FFFFFF] py-2 text-xs font-bold uppercase text-[#1A1A1A]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 flex-1">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#1A1A1A] bg-[#FFFDF7] px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center border-2 border-[#1A1A1A] bg-[#3B82F6] text-sm font-bold text-white shadow-[2px_2px_0_#1A1A1A] lg:hidden">
                ⚡
              </div>
              <h1 className="font-display text-lg font-bold uppercase tracking-tight text-[#1A1A1A] sm:text-xl">
                {activeTab === 'dashboard'
                  ? 'Dashboard'
                  : activeTab === 'convert'
                    ? 'Converter'
                    : activeTab === 'markets'
                      ? 'Markets'
                      : activeTab === 'chart-ai'
                        ? 'Chart & AI Desk'
                        : 'Saved & Alerts'}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'dashboard' && (
                <div className="relative hidden md:block">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#52525B]" />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Search currencies..."
                    className="neu-input w-48 py-1.5 pl-8 pr-3 text-xs font-bold"
                  />
                </div>
              )}

              <ConnectionBadge telemetry={connTelemetry} />

              {isPro ? (
                <span
                  className={`inline-flex items-center gap-1 border-2 border-[#1A1A1A] px-2.5 py-1 text-[10px] font-bold uppercase text-[#1A1A1A] shadow-[2px_2px_0_#1A1A1A] ${
                    profile?.is_admin ? 'bg-[#84CC16]' : 'bg-[#FACC15]'
                  }`}
                >
                  <Crown className="h-3 w-3" />
                  {profile?.is_admin ? 'ADMIN' : 'PRO'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setProModalOpen(true)}
                  className="neu-btn inline-flex items-center gap-1 bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1A1A1A] lg:hidden"
                >
                  <Crown className="h-3 w-3" />
                  <span>Pro</span>
                </button>
              )}

              {!userId && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthReason(undefined);
                    setAuthModalOpen(true);
                  }}
                  className="neu-btn bg-[#FFFFFF] px-3 py-1 text-[11px] font-bold uppercase text-[#1A1A1A] lg:hidden"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          {/* Active Page */}
          <main className="mx-auto max-w-[1360px] p-4 sm:p-6">
            {activeTab === 'dashboard' && (
              <DashboardPage
                tickers={tickers}
                fiatRates={fiatRates}
                searchQuery={globalSearch}
                odds={odds}
                oddsLoading={oddsLoading}
                onOpenPairChart={(sym) => {
                  setActiveSymbol(sym);
                  setActiveTab('chart-ai');
                }}
                onConvertPair={(from, to) => {
                  setFromCode(from);
                  setToCode(to);
                  setActiveTab('convert');
                }}
                onNavigateMarkets={() => setActiveTab('markets')}
              />
            )}

            {activeTab === 'convert' && (
              <ConvertPage
                tickers={tickers}
                fiatRates={fiatRates}
                fiatRefreshing={fiatRefreshing}
                onRefreshFiat={() => void refreshFiat()}
                fromCode={fromCode}
                toCode={toCode}
                onChangeFrom={setFromCode}
                onChangeTo={setToCode}
                odds={odds}
                oddsLoading={oddsLoading}
                onOpenCopilot={() => setCopilotOpen(true)}
              />
            )}

            {activeTab === 'markets' && (
              <MarketsPage
                tickers={tickers}
                fiatRates={fiatRates}
                activeSymbol={activeSymbol}
                watchlist={watchlist}
                onSelectPairForChart={(sym) => {
                  setActiveSymbol(sym);
                  setActiveTab('chart-ai');
                }}
                onConvertPair={(from, to) => {
                  setFromCode(from);
                  setToCode(to);
                  setActiveTab('convert');
                }}
                onToggleWatchlist={(sym) => void handleToggleWatchlist(sym)}
              />
            )}

            {activeTab === 'chart-ai' && (
              <ChartAiPage
                symbol={activeSymbol}
                timeframe={timeframe}
                candles={candles}
                latestCandle={latestCandle}
                candlesLoading={candlesLoading}
                ticker={tickers[activeSymbol]}
                telemetry={telemetry}
                deskMode={deskMode}
                deskState={deskState}
                odds={odds}
                oddsLoading={oddsLoading}
                profile={profile}
                onSymbolChange={setActiveSymbol}
                onTimeframeChange={setTimeframe}
                onDeskModeChange={setDeskMode}
                onRunDesk={() => void handleRunDesk()}
                onOpenProModal={() => setProModalOpen(true)}
                onOpenCopilot={() => setCopilotOpen(true)}
                onSaveReport={(r) => void handleSaveReport(r)}
                savingReport={savingReport}
                savedReportSuccess={savedReportSuccess}
              />
            )}

            {activeTab === 'watchlist' && (
              <WatchlistPage
                isSignedIn={Boolean(userId)}
                profile={profile}
                tickers={tickers}
                watchlist={watchlist}
                alerts={alerts}
                savedReports={savedReports}
                onRequireAuth={(reason) => {
                  setAuthReason(reason);
                  setAuthModalOpen(true);
                }}
                onSelectPairForChart={(sym) => {
                  setActiveSymbol(sym);
                  setActiveTab('chart-ai');
                }}
                onRemoveWatchlist={(id) => {
                  void removeFromWatchlist(id).then((ok) => {
                    if (ok) {
                      setWatchlist((prev) => prev.filter((w) => w.id !== id));
                    }
                  });
                }}
                onCreateAlert={async ({ symbol, targetPrice, direction }) => {
                  if (!userId) return;
                  if (
                    alerts.length >= 2 &&
                    !canUseFeature(profile, 'unlimited_alerts').allowed
                  ) {
                    setProModalOpen(true);
                    return;
                  }
                  const created = await createPriceAlert({
                    userId,
                    symbol,
                    targetPrice,
                    direction,
                  });
                  if (created) {
                    setAlerts((prev) => [created, ...prev]);
                  }
                }}
                onDeleteAlert={(id) => {
                  void deletePriceAlert(id).then((ok) => {
                    if (ok) setAlerts((prev) => prev.filter((a) => a.id !== id));
                  });
                }}
              />
            )}
          </main>
        </div>
      </div>

      {/* Floating Neubrutalist AI Copilot FAB */}
      <button
        type="button"
        onClick={() => setCopilotOpen(true)}
        aria-label="Open AI Copilot"
        className="neu-btn fixed bottom-20 right-4 z-30 flex items-center gap-2 bg-[#FACC15] px-4 py-3 text-xs font-bold uppercase text-[#1A1A1A] lg:bottom-6 lg:right-6"
      >
        <Bot className="h-4 w-4" />
        <span className="hidden sm:inline">AI Copilot</span>
      </button>

      {/* Mobile Bottom Neubrutalist Navigation */}
      <BottomGlassNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {/* Copilot Drawer */}
      <CopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        symbol={activeSymbol}
        timeframe={timeframe}
        spotPrice={
          tickers[activeSymbol]?.price ??
          telemetry?.price ??
          DEFAULT_CRYPTO_PAIRS[0].decimals
        }
        change24hPercent={tickers[activeSymbol]?.changePercent24h}
        fiatContext={activeTab === 'convert' ? fiatPairConversion : undefined}
        telemetry={telemetry}
        accessToken={accessToken}
      />

      {/* Auth Modal */}
      <AuthModal
        open={authModalOpen}
        supabaseReady={supabaseReady}
        reason={authReason}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          const sb = getSupabaseClient();
          if (sb) {
            void sb.auth.getSession().then(({ data }) => {
              if (data.session?.user.id) {
                void syncCloudData(
                  data.session.user.id,
                  data.session.access_token,
                );
              }
            });
          }
        }}
      />

      {/* Pro Upgrade Modal */}
      <ProUpgradeModal
        open={proModalOpen}
        accessToken={accessToken}
        userEmail={userEmail}
        onClose={() => setProModalOpen(false)}
        onRequireAuth={() => {
          setAuthReason('Sign in first to upgrade your account to NextRate Pro.');
          setAuthModalOpen(true);
        }}
        onUpgraded={() => {
          if (userId) void syncCloudData(userId, accessToken);
        }}
      />
    </div>
  );
}
export default App;
