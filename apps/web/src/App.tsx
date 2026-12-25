import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Lenis from 'lenis';
import { Toaster, toast } from 'sonner';
import {
  DEFAULT_CRYPTO_PAIRS,
  DEFAULT_FEATURE_FLAGS,
  type Candle,
  type CrowdOdd,
  type DeskMode,
  type DeskReport,
  type DynamicTickerItem,
  type FeatureFlags,
  type FiatRates,
  type PriceAlert,
  type SavedReportRow,
  type Ticker,
  type Timeframe,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bookmark,
  Bot,
  CandlestickChart,
  Crown,
  LayoutDashboard,
  LogIn,
  LogOut,
  Search,
  Settings,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import type { DeskStreamState } from './components/AiMarketDesk';
import { BottomGlassNav, type NavTab } from './components/BottomGlassNav';
import { ConnectionBadge } from './components/ConnectionBadge';
import type { ThemeMode } from './components/SecuritySettingsModal';
import {
  fetchCrowdOdds,
  fetchKlines,
  fetchMarketTickers,
  fetchRuntimeFlags,
  streamAiDesk,
} from './lib/apiClient';
import {
  canUseFeature,
  hasProOrAdminAccess,
  incrementGuestQuickScansToday,
} from './lib/entitlements';
import {
  buildAssetCatalog,
  convertUniversalAmount,
  fetchFiatRates,
} from './lib/fiatEngine';
import { computeQuantTelemetry } from './lib/quantEngine';
import {
  addToWatchlist,
  createPriceAlert,
  deletePriceAlert,
  deleteSavedReport,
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

// Code-split pages & heavy modals/drawers
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ConvertPage = lazy(() =>
  import('./pages/ConvertPage').then((m) => ({ default: m.ConvertPage })),
);
const MarketsPage = lazy(() =>
  import('./pages/MarketsPage').then((m) => ({ default: m.MarketsPage })),
);
const ChartAiPage = lazy(() =>
  import('./pages/ChartAiPage').then((m) => ({ default: m.ChartAiPage })),
);
const WatchlistPage = lazy(() =>
  import('./pages/WatchlistPage').then((m) => ({ default: m.WatchlistPage })),
);
const CopilotDrawer = lazy(() =>
  import('./components/CopilotDrawer').then((m) => ({
    default: m.CopilotDrawer,
  })),
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal })),
);
const ProUpgradeModal = lazy(() =>
  import('./components/ProUpgradeModal').then((m) => ({
    default: m.ProUpgradeModal,
  })),
);
const SecuritySettingsModal = lazy(() =>
  import('./components/SecuritySettingsModal').then((m) => ({
    default: m.SecuritySettingsModal,
  })),
);
const AdminControlDrawer = lazy(() =>
  import('./components/AdminControlDrawer').then((m) => ({
    default: m.AdminControlDrawer,
  })),
);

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

const THEME_STORAGE_KEY = 'nextrate_theme_v2';

function PageSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="neu-card h-24 animate-pulse bg-[#FFF8E7]" />
        <div className="neu-card h-24 animate-pulse bg-[#FFF8E7]" />
        <div className="neu-card h-24 animate-pulse bg-[#FFF8E7]" />
        <div className="neu-card h-24 animate-pulse bg-[#FFF8E7]" />
      </div>
      <div className="neu-card h-72 animate-pulse bg-[#FFF8E7]" />
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [activeSymbol, setActiveSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [globalSearch, setGlobalSearch] = useState('');

  // Theme preference persisted in localStorage
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'obsidian' || saved === 'oled' || saved === 'neubrutalism') {
        return saved;
      }
    } catch {
      // Ignore storage failures
    }
    return 'neubrutalism';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  // Runtime feature flags
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);
  useEffect(() => {
    void fetchRuntimeFlags().then(setFlags);
  }, []);

  // Converter state
  const [fromCode, setFromCode] = useState('BTC');
  const [toCode, setToCode] = useState('INR');

  // Live market state
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});
  const [cryptoCatalog, setCryptoCatalog] = useState<DynamicTickerItem[]>([]);
  const [connTelemetry, setConnTelemetry] = useState<ConnectionTelemetry>(
    marketStream.getTelemetry(),
  );
  const prevStreamStateRef = useRef<ConnectionTelemetry['state']>('reconnecting');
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);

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

  // Delayed delete timers for 5-second Undo
  const pendingDeleteTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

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

  // Start WebSocket manager + failover toast
  useEffect(() => {
    marketStream.start();
    const unsubTickers = marketStream.subscribeTickers(setTickers);
    const unsubTelemetry = marketStream.subscribeTelemetry((next) => {
      setConnTelemetry(next);
      if (
        prevStreamStateRef.current !== 'failover' &&
        next.state === 'failover'
      ) {
        toast.warning('Switched to Coinbase failover WebSocket stream');
      }
      prevStreamStateRef.current = next.state;
    });
    return () => {
      unsubTickers();
      unsubTelemetry();
      marketStream.stop();
    };
  }, []);

  // Fiat engine loader + dynamic 250+ crypto tickers loader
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

  const refreshMarketCatalog = useCallback(async () => {
    try {
      const res = await fetchMarketTickers();
      setCryptoCatalog(res.tickers);
      marketStream.seedTickers(res.tickers);
    } catch {
      // Fallback gracefully to WS + starter pairs
    }
  }, []);

  useEffect(() => {
    void refreshFiat();
    void refreshMarketCatalog();
    const fiatTimer = setInterval(() => void refreshFiat(), 180_000);
    const catalogTimer = setInterval(() => void refreshMarketCatalog(), 60_000);
    return () => {
      clearInterval(fiatTimer);
      clearInterval(catalogTimer);
    };
  }, [refreshFiat, refreshMarketCatalog]);

  const assetCatalog = useMemo(
    () => buildAssetCatalog({ tickers, cryptoCatalog, fiatRates }),
    [tickers, cryptoCatalog, fiatRates],
  );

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

  // Crowd probability pulse loader (gated by feature flag)
  useEffect(() => {
    if (!flags.crowd_odds_widget) {
      setOdds([]);
      setOddsLoading(false);
      return;
    }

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
  }, [activeSymbol, fromCode, activeTab, flags.crowd_odds_widget]);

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

    if (deskMode === 'deep' && !flags.ai_deep_desk) {
      toast.error('Deep AI Desk is temporarily paused by administrator');
      return;
    }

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

  // Delayed optimistic delete helper (5s Undo)
  const scheduleDelayedDelete = useCallback(
    <T extends { id: string }>(params: {
      key: string;
      item: T;
      label: string;
      setList: React.Dispatch<React.SetStateAction<T[]>>;
      commitFn: (id: string) => Promise<boolean>;
    }) => {
      params.setList((prev) => prev.filter((x) => x.id !== params.item.id));

      const timer = setTimeout(() => {
        pendingDeleteTimers.current.delete(params.key);
        void params.commitFn(params.item.id);
      }, 5000);

      pendingDeleteTimers.current.set(params.key, timer);

      toast(`${params.label} removed`, {
        duration: 5000,
        action: {
          label: 'Undo',
          onClick: () => {
            const activeTimer = pendingDeleteTimers.current.get(params.key);
            if (activeTimer) {
              clearTimeout(activeTimer);
              pendingDeleteTimers.current.delete(params.key);
            }
            params.setList((prev) => [params.item, ...prev]);
            toast.success(`${params.label} restored`);
          },
        },
      });
    },
    [],
  );

  const handleToggleWatchlist = async (symbol: string) => {
    if (!userId) {
      setAuthReason('Sign in to bookmark pairs to your Cloud Watchlist.');
      setAuthModalOpen(true);
      return;
    }
    const existing = watchlist.find((w) => w.symbol === symbol);
    if (existing) {
      scheduleDelayedDelete({
        key: `wl:${existing.id}`,
        item: existing,
        label: existing.symbol,
        setList: setWatchlist,
        commitFn: removeFromWatchlist,
      });
    } else {
      const created = await addToWatchlist(userId, symbol, 'crypto');
      if (created) {
        setWatchlist((prev) => [...prev, created]);
        toast.success(`${symbol} added to Watchlist`);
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
        toast.success(`${report.symbol} AI report saved to cloud`);
      }
    } finally {
      setSavingReport(false);
    }
  };

  const handleSignOut = async () => {
    await getSupabaseClient()?.auth.signOut();
    toast.info('Signed out');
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
      <Toaster
        position="bottom-center"
        toastOptions={{
          style: {
            background: 'rgba(18, 22, 31, 0.92)',
            color: '#F8FAFC',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            backdropFilter: 'blur(16px)',
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: '12px',
            fontWeight: 600,
          },
        }}
      />

      {flags.maintenance_banner && (
        <div className="flex items-center justify-center gap-2 border-b-[3px] border-[#1A1A1A] bg-[#FACC15] px-4 py-2 text-xs font-bold uppercase text-[#1A1A1A]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Scheduled maintenance active — live prices continue streaming while
            some AI or billing actions may be paused.
          </span>
        </div>
      )}

      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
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
            {profile?.is_admin && (
              <button
                type="button"
                onClick={() => setAdminDrawerOpen(true)}
                className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#84CC16] py-2 text-xs font-bold uppercase text-[#1A1A1A]"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Admin Kill-Switch</span>
              </button>
            )}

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
              flags.razorpay_billing && (
                <button
                  type="button"
                  onClick={() => setProModalOpen(true)}
                  className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FACC15] py-2.5 text-xs font-bold uppercase text-[#1A1A1A]"
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>Upgrade to Pro</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FFFFFF] py-2 text-xs font-bold uppercase text-[#1A1A1A]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Theme & 2FA</span>
            </button>

            {userId ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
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

              {profile?.is_admin && (
                <button
                  type="button"
                  onClick={() => setAdminDrawerOpen(true)}
                  className="neu-btn inline-flex items-center gap-1 bg-[#84CC16] px-2.5 py-1 text-[10px] font-bold uppercase text-[#1A1A1A] lg:hidden"
                >
                  <Sliders className="h-3 w-3" />
                  <span>Flags</span>
                </button>
              )}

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
                flags.razorpay_billing && (
                  <button
                    type="button"
                    onClick={() => setProModalOpen(true)}
                    className="neu-btn inline-flex items-center gap-1 bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1A1A1A] lg:hidden"
                  >
                    <Crown className="h-3 w-3" />
                    <span>Pro</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Theme & 2FA Settings"
                className="neu-btn bg-[#FFFFFF] p-1.5 text-[#1A1A1A] lg:hidden"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>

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

          <main className="mx-auto max-w-[1360px] p-4 sm:p-6">
            <Suspense fallback={<PageSkeleton />}>
              {activeTab === 'dashboard' && (
                <DashboardPage
                  tickers={tickers}
                  fiatRates={fiatRates}
                  searchQuery={globalSearch}
                  odds={flags.crowd_odds_widget ? odds : []}
                  oddsLoading={flags.crowd_odds_widget ? oddsLoading : false}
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
                  assetCatalog={assetCatalog}
                  fiatRefreshing={fiatRefreshing}
                  onRefreshFiat={() => void refreshFiat()}
                  fromCode={fromCode}
                  toCode={toCode}
                  onChangeFrom={setFromCode}
                  onChangeTo={setToCode}
                  odds={flags.crowd_odds_widget ? odds : []}
                  oddsLoading={flags.crowd_odds_widget ? oddsLoading : false}
                  onOpenCopilot={() => setCopilotOpen(true)}
                />
              )}

              {activeTab === 'markets' && (
                <MarketsPage
                  tickers={tickers}
                  fiatRates={fiatRates}
                  assetCatalog={assetCatalog}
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
                  cryptoCatalog={cryptoCatalog}
                  timeframe={timeframe}
                  candles={candles}
                  latestCandle={latestCandle}
                  candlesLoading={candlesLoading}
                  ticker={tickers[activeSymbol]}
                  telemetry={telemetry}
                  deskMode={deskMode}
                  deskState={deskState}
                  odds={flags.crowd_odds_widget ? odds : []}
                  oddsLoading={flags.crowd_odds_widget ? oddsLoading : false}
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
                  onRemoveWatchlist={(item) => {
                    scheduleDelayedDelete({
                      key: `wl:${item.id}`,
                      item,
                      label: item.symbol,
                      setList: setWatchlist,
                      commitFn: removeFromWatchlist,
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
                      toast.success(
                        `Alert set for ${symbol} ${direction} $${targetPrice.toLocaleString()}`,
                      );
                    }
                  }}
                  onDeleteAlert={(alert) => {
                    scheduleDelayedDelete({
                      key: `al:${alert.id}`,
                      item: alert,
                      label: `${alert.symbol} alert`,
                      setList: setAlerts,
                      commitFn: deletePriceAlert,
                    });
                  }}
                  onDeleteReport={(report) => {
                    scheduleDelayedDelete({
                      key: `rep:${report.id}`,
                      item: report,
                      label: `${report.symbol} report`,
                      setList: setSavedReports,
                      commitFn: deleteSavedReport,
                    });
                  }}
                />
              )}
            </Suspense>
          </main>
        </div>
      </div>

      {/* Floating AI Copilot FAB */}
      {flags.ai_copilot_chat && (
        <button
          type="button"
          onClick={() => setCopilotOpen(true)}
          aria-label="Open AI Copilot"
          className="neu-btn fixed bottom-20 right-4 z-30 flex items-center gap-2 bg-[#FACC15] px-4 py-3 text-xs font-bold uppercase text-[#1A1A1A] lg:bottom-6 lg:right-6"
        >
          <Bot className="h-4 w-4" />
          <span className="hidden sm:inline">AI Copilot</span>
        </button>
      )}

      {/* Mobile Bottom Navigation */}
      <BottomGlassNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <Suspense fallback={null}>
        {copilotOpen && (
          <CopilotDrawer
            open={copilotOpen}
            enabled={flags.ai_copilot_chat}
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
        )}

        {authModalOpen && (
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
        )}

        {proModalOpen && (
          <ProUpgradeModal
            open={proModalOpen}
            accessToken={accessToken}
            userEmail={userEmail}
            onClose={() => setProModalOpen(false)}
            onRequireAuth={() => {
              setAuthReason(
                'Sign in first to upgrade your account to NextRate Pro.',
              );
              setAuthModalOpen(true);
            }}
            onUpgraded={() => {
              if (userId) void syncCloudData(userId, accessToken);
            }}
          />
        )}

        {settingsOpen && (
          <SecuritySettingsModal
            open={settingsOpen}
            userId={userId}
            theme={theme}
            onThemeChange={setTheme}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {adminDrawerOpen && profile?.is_admin && (
          <AdminControlDrawer
            open={adminDrawerOpen}
            onClose={() => setAdminDrawerOpen(false)}
            flags={flags}
            accessToken={accessToken}
            onFlagsUpdated={setFlags}
          />
        )}
      </Suspense>
    </div>
  );
}
export default App;
