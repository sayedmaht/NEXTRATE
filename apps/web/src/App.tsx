import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_FEATURE_FLAGS,
  chartSymbolToAssetCode,
  type Candle,
  type CrowdOdd,
  type DeskMode,
  type DeskReport,
  type FeatureFlags,
  type PortfolioHolding,
  type PriceAlert,
  type QuantTelemetry,
  type SavedReportRow,
  type Timeframe,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Bookmark,
  Bot,
  Briefcase,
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
import { useMarket } from './context/MarketContext';
import { useSeoMeta } from './hooks/useSeoMeta';
import {
  fetchCrowdOdds,
  fetchKlines,
  fetchRuntimeFlags,
  streamAiDesk,
} from './lib/apiClient';
import {
  canUseFeature,
  hasProOrAdminAccess,
  incrementGuestQuickScansToday,
} from './lib/entitlements';
import { convertUniversalAmount } from './lib/fiatEngine';
import { notify } from './lib/notify';
import {
  addToWatchlist,
  cleanOAuthParamsFromUrl,
  createPortfolioHolding,
  createPriceAlert,
  deletePortfolioHolding,
  deletePriceAlert,
  deleteSavedReport,
  extractOAuthErrorFromUrl,
  fetchPortfolioHoldings,
  fetchPriceAlerts,
  fetchSavedReports,
  fetchUserProfile,
  fetchWatchlist,
  getSupabaseClient,
  hasOAuthCallbackInUrl,
  hasPotentialSupabaseSession,
  initSupabase,
  isSupabaseConfigured,
  removeFromWatchlist,
  saveDeskReportToCloud,
} from './lib/supabase';
import { marketStream } from './lib/wsManager';
import { ConvertPage } from './pages/ConvertPage';
import { DashboardPage } from './pages/DashboardPage';

const LazyToaster = lazy(() =>
  import('sonner').then((m) => ({ default: m.Toaster })),
);

// Code-split secondary & heavy pages and modals/drawers
const MarketsPage = lazy(() =>
  import('./pages/MarketsPage').then((m) => ({ default: m.MarketsPage })),
);
const ChartAiPage = lazy(() =>
  import('./pages/ChartAiPage').then((m) => ({ default: m.ChartAiPage })),
);
const PortfolioPage = lazy(() =>
  import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })),
);
const WatchlistPage = lazy(() =>
  import('./pages/WatchlistPage').then((m) => ({ default: m.WatchlistPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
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

type ExtraView = 'privacy' | 'terms' | 'not-found' | null;

const TAB_PATH_MAP: Record<NavTab, string> = {
  dashboard: '/',
  convert: '/converter',
  markets: '/markets',
  'chart-ai': '/chart',
  portfolio: '/portfolio',
  watchlist: '/watchlist',
};

const TAB_SEO_MAP: Record<
  NavTab,
  { title: string; description: string; ogDescription?: string; noindex: boolean }
> = {
  dashboard: {
    title: 'NextRate AI — Live 500+ Crypto, FX & Gold Converter + AI',
    description:
      'Convert 350+ live cryptocurrencies, 165+ world fiat currencies, and precious metals in real time with pro charts, quant math, and a 4-agent AI market desk.',
    ogDescription:
      'Convert 350+ live crypto coins, 165+ fiat currencies & gold in real time with pro charts and a 4-agent AI desk.',
    noindex: false,
  },
  convert: {
    title: 'Live Currency & Crypto Converter (500+ Assets) — NextRate AI',
    description:
      'Instant cross-rate converter across 350+ cryptocurrencies, 165+ fiat currencies, and Gold/Silver/Platinum with 6-currency matrix and bank fee simulator.',
    noindex: false,
  },
  markets: {
    title: 'Live 350+ Crypto & 165+ World Fiat Markets — NextRate AI',
    description:
      'Browse real-time WebSocket crypto prices, volume surge breakouts, dip screener, and 165+ world fiat currencies & precious metals.',
    noindex: false,
  },
  'chart-ai': {
    title: 'Live Crypto Charts, Quant Telemetry & 4-Agent AI Desk — NextRate AI',
    description:
      'Interactive TradingView v5 candlestick charts, live RSI/MACD/EMA/ATR quant metrics, multi-timeframe confluence, and streaming 4-Agent AI Market Desk.',
    noindex: false,
  },
  portfolio: {
    title: 'Multi-Asset Crypto, Fiat & Gold Portfolio — NextRate AI',
    description:
      'Track live net worth and unrealized P&L across crypto, world fiat currencies, and precious metals.',
    noindex: true,
  },
  watchlist: {
    title: 'Cloud Watchlist & Price Alerts — NextRate AI',
    description:
      'Manage cloud watchlists, Telegram/Webhook price alerts, and saved AI Market Desk reports.',
    noindex: true,
  },
};

function resolveInitialRoute(): {
  tab: NavTab;
  extra: ExtraView;
  playbook: boolean;
  openAdmin: boolean;
  openSettings: boolean;
} {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (path === '/') {
    return { tab: 'dashboard', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/converter' || path === '/convert') {
    return { tab: 'convert', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/markets') {
    return { tab: 'markets', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/chart' || path === '/chart-ai') {
    return { tab: 'chart-ai', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/playbook') {
    return { tab: 'chart-ai', extra: null, playbook: true, openAdmin: false, openSettings: false };
  }
  if (path === '/portfolio') {
    return { tab: 'portfolio', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/watchlist') {
    return { tab: 'watchlist', extra: null, playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/admin') {
    return { tab: 'dashboard', extra: null, playbook: false, openAdmin: true, openSettings: false };
  }
  if (path === '/settings') {
    return { tab: 'dashboard', extra: null, playbook: false, openAdmin: false, openSettings: true };
  }
  if (path === '/privacy') {
    return { tab: 'dashboard', extra: 'privacy', playbook: false, openAdmin: false, openSettings: false };
  }
  if (path === '/terms') {
    return { tab: 'dashboard', extra: 'terms', playbook: false, openAdmin: false, openSettings: false };
  }
  return { tab: 'dashboard', extra: 'not-found', playbook: false, openAdmin: false, openSettings: false };
}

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
  const {
    tickers,
    cryptoCatalog,
    fiatRates,
    fiatRefreshing,
    assetCatalog,
    connTelemetry,
    refreshFiat,
  } = useMarket();

  const initialRoute = useMemo(() => resolveInitialRoute(), []);
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [extraView, setExtraView] = useState<ExtraView>(initialRoute.extra);
  const [isPlaybookRoute, setIsPlaybookRoute] = useState(initialRoute.playbook);
  const [activeSymbol, setActiveSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [globalSearch, setGlobalSearch] = useState('');
  const playbookSectionRef = useRef<HTMLDivElement>(null);

  const navigateTab = useCallback((tab: NavTab) => {
    setExtraView(null);
    setIsPlaybookRoute(false);
    setActiveTab(tab);
  }, []);

  const currentSeo = useMemo(() => {
    if (isPlaybookRoute && activeTab === 'chart-ai' && extraView === null) {
      return {
        title: "Real-Money Pro Traders' Playbook & AI Explainer — NextRate AI",
        description:
          'Evaluate 8 real-money trader playbooks (Turtle Traders, Minervini VCP, Paul Tudor Jones, Darvas Box, Raschke Holy Grail) live across 500+ assets.',
        canonicalPath: '/playbook',
        noindex: false,
      };
    }
    const base = TAB_SEO_MAP[activeTab];
    const pathNow =
      window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
    const isAdminOrSettings = pathNow === '/admin' || pathNow === '/settings';
    return {
      title: base.title,
      description: base.description,
      ogDescription: base.ogDescription,
      canonicalPath: isAdminOrSettings ? pathNow : TAB_PATH_MAP[activeTab],
      noindex: base.noindex || isAdminOrSettings,
    };
  }, [activeTab, extraView, isPlaybookRoute]);

  useSeoMeta(
    extraView === null
      ? currentSeo
      : {
          title: currentSeo.title,
          description: currentSeo.description,
          ogDescription: currentSeo.ogDescription,
          canonicalPath:
            extraView === 'privacy'
              ? '/privacy'
              : extraView === 'terms'
                ? '/terms'
                : '/',
          noindex: extraView === 'not-found',
        },
  );

  // Sync URL path on route transitions + handle browser back/forward
  useEffect(() => {
    if (extraView === 'not-found') return;
    const targetPath =
      extraView === 'privacy'
        ? '/privacy'
        : extraView === 'terms'
          ? '/terms'
          : isPlaybookRoute && activeTab === 'chart-ai'
            ? '/playbook'
            : TAB_PATH_MAP[activeTab] ?? '/';
    const currentPath =
      window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
    if (
      currentPath !== targetPath &&
      !(currentPath === '/admin' || currentPath === '/settings')
    ) {
      window.history.pushState({}, '', targetPath);
    }
  }, [activeTab, extraView, isPlaybookRoute]);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveInitialRoute();
      setActiveTab(next.tab);
      setExtraView(next.extra);
      setIsPlaybookRoute(next.playbook);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!initialRoute.playbook) return;
    const t = setTimeout(() => {
      playbookSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 300);
    return () => clearTimeout(t);
  }, [initialRoute.playbook]);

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

  // Runtime feature flags (deferred slightly so initial paint finishes first)
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);
  const [toasterReady, setToasterReady] = useState(false);
  useEffect(() => {
    const tFlags = setTimeout(() => {
      void fetchRuntimeFlags().then(setFlags);
    }, 150);
    const tToast = setTimeout(() => setToasterReady(true), 400);
    return () => {
      clearTimeout(tFlags);
      clearTimeout(tToast);
    };
  }, []);

  // Converter state
  const [fromCode, setFromCode] = useState('BTC');
  const [toCode, setToCode] = useState('INR');

  // Failover toast notification
  const prevStreamStateRef = useRef(connTelemetry.state);
  useEffect(() => {
    if (
      prevStreamStateRef.current !== 'failover' &&
      connTelemetry.state === 'failover'
    ) {
      notify.warning('Switched to failover WebSocket/polling stream');
    }
    prevStreamStateRef.current = connTelemetry.state;
  }, [connTelemetry.state]);

  // Chart candles & Telemetry (loaded on demand when Chart & AI or Copilot is active)
  const [candles, setCandles] = useState<Candle[]>([]);
  const [latestCandle, setLatestCandle] = useState<Candle | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(false);
  const [telemetry, setTelemetry] = useState<QuantTelemetry | null>(null);

  // Crowd odds (starts loading=true to prevent 0px -> skeleton layout shift)
  const [odds, setOdds] = useState<CrowdOdd[]>([]);
  const [oddsLoading, setOddsLoading] = useState(true);

  // AI Desk
  const [deskMode, setDeskMode] = useState<DeskMode>('quick');
  const [deskState, setDeskState] = useState<DeskStreamState>(INITIAL_DESK_STATE);
  const deskAbortRef = useRef<AbortController | null>(null);

  // Copilot + Modals
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(initialRoute.openSettings);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(initialRoute.openAdmin);

  // Supabase User + Cloud Data
  const [supabaseReady, setSupabaseReady] = useState(isSupabaseConfigured());
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReportRow[]>([]);
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [savingReport, setSavingReport] = useState(false);
  const [savedReportSuccess, setSavedReportSuccess] = useState(false);
  const [, setGuestQuotaVersion] = useState(0);

  // Delayed delete timers for 5-second Undo
  const pendingDeleteTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  // Lenis smooth scroll (loaded lazily after LCP)
  useEffect(() => {
    let disposed = false;
    let rafId = 0;
    let destroyLenis: (() => void) | null = null;

    const timer = setTimeout(() => {
      void import('lenis').then(({ default: Lenis }) => {
        if (disposed) return;
        const lenis = new Lenis({
          duration: 1.0,
          smoothWheel: true,
        });
        const raf = (time: number) => {
          lenis.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);
        destroyLenis = () => {
          cancelAnimationFrame(rafId);
          lenis.destroy();
        };
      });
    }, 1000);

    return () => {
      disposed = true;
      clearTimeout(timer);
      destroyLenis?.();
    };
  }, []);

  // Candles loader + live candle subscription (active only for Chart & AI or Copilot)
  const needsChartData = activeTab === 'chart-ai' || copilotOpen;
  useEffect(() => {
    if (!needsChartData) return;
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
  }, [activeSymbol, timeframe, needsChartData]);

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
        : chartSymbolToAssetCode(activeSymbol);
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
      const [prof, wl, al, rep, hold] = await Promise.all([
        fetchUserProfile(uid, token),
        fetchWatchlist(uid),
        fetchPriceAlerts(uid),
        fetchSavedReports(uid),
        fetchPortfolioHoldings(uid),
      ]);
      setProfile(prof);
      setWatchlist(wl);
      setAlerts(al);
      setSavedReports(rep);
      setHoldings(hold);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const oauthErr = extractOAuthErrorFromUrl();
    if (oauthErr) {
      notify.error(`Google sign-in failed: ${oauthErr}`);
      cleanOAuthParamsFromUrl();
    }

    const hadOAuthCallback = hasOAuthCallbackInUrl();

    const bootSupabase = () => {
      void initSupabase().then((sb) => {
        if (!active || !sb) return;
        setSupabaseReady(true);

        void sb.auth.getSession().then(({ data, error }) => {
          if (!active) return;
          if (error) {
            notify.error(error.message);
            cleanOAuthParamsFromUrl();
            return;
          }
          const sess = data.session;
          setUserId(sess?.user.id ?? null);
          setUserEmail(sess?.user.email ?? null);
          setAccessToken(sess?.access_token ?? null);
          if (sess?.user.id) {
            void syncCloudData(sess.user.id, sess.access_token);
            if (hadOAuthCallback) {
              cleanOAuthParamsFromUrl();
              notify.success(
                `Signed in as ${sess.user.email ?? 'Google User'}`,
              );
            }
          }
        });

        const { data: listener } = sb.auth.onAuthStateChange((event, sess) => {
          setUserId(sess?.user.id ?? null);
          setUserEmail(sess?.user.email ?? null);
          setAccessToken(sess?.access_token ?? null);
          if (sess?.user.id) {
            void syncCloudData(sess.user.id, sess.access_token);
            if (event === 'SIGNED_IN' && hasOAuthCallbackInUrl()) {
              cleanOAuthParamsFromUrl();
            }
          } else {
            setProfile(null);
            setWatchlist([]);
            setAlerts([]);
            setSavedReports([]);
            setHoldings([]);
          }
        });

        unsubscribe = () => listener.subscription.unsubscribe();
      });
    };

    if (hasPotentialSupabaseSession()) {
      bootSupabase();
    } else {
      idleTimer = setTimeout(bootSupabase, 1800);
    }

    return () => {
      active = false;
      if (idleTimer) clearTimeout(idleTimer);
      unsubscribe?.();
    };
  }, [syncCloudData]);

  // Client-side deterministic QuantTelemetry (dynamically loaded only when needed)
  useEffect(() => {
    if (!needsChartData || candles.length === 0) {
      setTelemetry(null);
      return;
    }
    let cancelled = false;
    void import('./lib/quantEngine').then(({ computeQuantTelemetry }) => {
      if (cancelled) return;
      setTelemetry(computeQuantTelemetry(activeSymbol, timeframe, candles));
    });
    return () => {
      cancelled = true;
    };
  }, [activeSymbol, timeframe, candles, needsChartData]);

  const isAdmin = Boolean(profile?.is_admin);
  const isPro = hasProOrAdminAccess(profile);

  const openProUpgradeOrAdminInfo = useCallback(() => {
    if (isAdmin) {
      notify.success('Admin access active — all Pro features are unlocked');
      return;
    }
    void initSupabase();
    setProModalOpen(true);
  }, [isAdmin]);

  // Stream 4-Agent AI Desk
  const handleRunDesk = async () => {
    if (!telemetry) return;

    if (deskMode === 'deep' && !flags.ai_deep_desk) {
      notify.error('Deep AI Desk is temporarily paused by administrator');
      return;
    }

    if (deskMode === 'quick') {
      const gate = canUseFeature(profile, 'quick_scan');
      if (!gate.allowed) {
        if (gate.requiresAuth && !userId) {
          setAuthReason(
            gate.reason ??
              'Sign in free to unlock more scans or upgrade to Pro',
          );
          setAuthModalOpen(true);
        } else {
          openProUpgradeOrAdminInfo();
        }
        return;
      }
    } else {
      const gate = canUseFeature(profile, 'deep_desk');
      if (!gate.allowed) {
        openProUpgradeOrAdminInfo();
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
          setGuestQuotaVersion((v) => v + 1);
        } else if (userId) {
          void fetchUserProfile(userId, accessToken).then(setProfile);
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Unable to complete AI Market Desk scan.';
      if (!profile && errMsg.includes('Sign in free')) {
        setGuestQuotaVersion((v) => v + 1);
      }
      setDeskState((prev) => ({
        ...prev,
        running: false,
        activeAgent: null,
        error: errMsg,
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

      notify(`${params.label} removed`, {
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
            notify.success(`${params.label} restored`);
          },
        },
      });
    },
    [],
  );

  const handleToggleWatchlist = async (symbol: string) => {
    if (!userId) {
      void initSupabase();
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
        notify.success(`${symbol} added to Watchlist`);
      }
    }
  };

  const handleSaveReport = async (report: DeskReport) => {
    if (!userId) {
      void initSupabase();
      setAuthReason('Sign in to save AI Market Desk reports to the cloud.');
      setAuthModalOpen(true);
      return;
    }
    if (!canUseFeature(profile, 'saved_reports').allowed) {
      openProUpgradeOrAdminInfo();
      return;
    }
    setSavingReport(true);
    try {
      const row = await saveDeskReportToCloud(userId, report);
      if (row) {
        setSavedReports((prev) => [row, ...prev]);
        setSavedReportSuccess(true);
        notify.success(`${report.symbol} AI report saved to cloud`);
      }
    } finally {
      setSavingReport(false);
    }
  };

  const handleOpenPlaybook = () => {
    setExtraView(null);
    setIsPlaybookRoute(true);
    setActiveTab('chart-ai');
    setTimeout(() => {
      playbookSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 140);
  };

  const handleSignOut = async () => {
    await getSupabaseClient()?.auth.signOut();
    notify.info('Signed out');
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
    {
      id: 'portfolio',
      label: 'Portfolio',
      badge: isPro ? undefined : 'PRO',
      icon: Briefcase,
    },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
  ];

  const pageTitle =
    extraView === 'privacy'
      ? 'Privacy Policy'
      : extraView === 'terms'
        ? 'Terms of Service'
        : extraView === 'not-found'
          ? 'Page Not Found'
          : activeTab === 'dashboard'
            ? 'Dashboard'
            : activeTab === 'convert'
              ? 'Converter'
              : activeTab === 'markets'
                ? 'Markets'
                : activeTab === 'chart-ai'
                  ? 'Chart & AI Desk'
                  : activeTab === 'portfolio'
                    ? 'Portfolio'
                    : 'Saved & Alerts';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FFFDF7] pb-24 text-[#1A1A1A] lg:pb-10">
      {toasterReady && (
        <Suspense fallback={null}>
          <LazyToaster
            position="bottom-center"
            toastOptions={{
              style: {
                background: '#FFFFFF',
                color: '#111111',
                border: '2px solid #111111',
                boxShadow: '4px 4px 0px #111111',
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: '12px',
                fontWeight: 700,
              },
            }}
          />
        </Suspense>
      )}

      {flags.maintenance_banner && (
        <div className="flex items-center justify-center gap-2 border-b-[3px] border-[#1A1A1A] bg-[#FDE047] px-4 py-2 text-xs font-bold uppercase text-[#111111]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Scheduled maintenance active — live prices continue streaming while
            some AI or billing actions may be paused.
          </span>
        </div>
      )}

      <div className="flex min-h-screen">
        {/* Slim Desktop Sidebar */}
        <aside className="hidden w-[220px] shrink-0 border-r-[3px] border-[#111111] bg-[#FFFFFF] lg:flex lg:flex-col lg:justify-between">
          <div>
            <div className="border-b-[3px] border-[#111111] bg-[#FDE047] px-4 py-4">
              <div className="flex items-center gap-2.5">
                <div
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-[#111111] bg-[#0369A1] text-base font-bold text-white shadow-[3px_3px_0_#111111]"
                >
                  ⚡
                </div>
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-black uppercase tracking-tight text-[#111111]">
                    NextRate AI
                  </div>
                  <div className="text-[10px] font-bold uppercase text-[#111111]">
                    Terminal v2.5
                  </div>
                </div>
              </div>
            </div>

            <nav aria-label="Desktop Navigation" className="space-y-1 p-3">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#52525B]">
                Navigation
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = extraView === null && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    className={`flex w-full items-center justify-between border-2 px-3 py-2 text-xs font-bold uppercase transition ${
                      active
                        ? 'border-[#111111] bg-[#0369A1] text-white shadow-[3px_3px_0_#111111]'
                        : 'border-transparent text-[#111111] hover:border-[#111111] hover:bg-[#FFF8E7]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={`border border-[#111111] px-1.5 py-0.5 text-[9px] font-bold ${
                          active
                            ? 'bg-[#FDE047] text-[#111111]'
                            : item.badge === 'PRO'
                              ? 'bg-[#BAE6FD] text-[#111111]'
                              : 'bg-[#DCFCE7] text-[#14532D]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleOpenPlaybook}
                className="flex w-full items-center justify-between border-2 border-transparent px-3 py-2 text-xs font-bold uppercase text-[#111111] transition hover:border-[#111111] hover:bg-[#FFF8E7]"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Playbook</span>
                </span>
                <span className="border border-[#111111] bg-[#FDE047] px-1.5 py-0.5 text-[9px] font-bold text-[#111111]">
                  {isPro ? '8' : '8 PRO'}
                </span>
              </button>
            </nav>
          </div>

          <div className="space-y-2 border-t-[3px] border-[#111111] bg-[#FFF8E7] p-3">
            {isAdmin ? (
              <>
                <div className="border-2 border-[#111111] bg-[#FDE047] px-2.5 py-2 text-center shadow-[2px_2px_0px_#111111]">
                  <div className="text-[11px] font-black uppercase tracking-tight text-[#111111]">
                    ★ ADMIN • PRO UNLOCKED
                  </div>
                  <div className="mt-0.5 text-[10px] font-bold text-[#111111]">
                    Zero Paywalls Active
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAdminDrawerOpen(true)}
                  className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#0369A1] py-2 text-xs font-bold uppercase text-white"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ADMIN PANEL</span>
                </button>
              </>
            ) : isPro ? (
              <div className="border-2 border-[#111111] bg-[#FDE047] px-2.5 py-2 text-center text-xs font-bold uppercase shadow-[2px_2px_0_#111111]">
                <div className="flex items-center justify-center gap-1.5">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pro Plan Active</span>
                </div>
                <div className="mt-0.5 text-[10px] font-bold text-[#111111]">
                  All 7 Pro Features Unlocked
                </div>
              </div>
            ) : (
              flags.razorpay_billing && (
                <button
                  type="button"
                  onClick={() => {
                    void initSupabase();
                    setProModalOpen(true);
                  }}
                  className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FDE047] py-2.5 text-xs font-bold uppercase text-[#111111]"
                >
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upgrade to Pro</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                void initSupabase();
                setSettingsOpen(true);
              }}
              className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FFFFFF] py-2 text-xs font-bold uppercase text-[#111111]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Theme &amp; 2FA</span>
            </button>

            {userId ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                className="neu-btn flex w-full items-center justify-between bg-[#FFFFFF] px-3 py-2 text-[11px] font-bold text-[#111111]"
              >
                <span className="truncate">{userEmail ?? 'Signed In'}</span>
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void initSupabase();
                  setAuthReason(undefined);
                  setAuthModalOpen(true);
                }}
                className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#FFFFFF] py-2 text-xs font-bold uppercase text-[#111111]"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}

            <div className="flex items-center justify-center gap-3 pt-1 text-[11px] font-bold text-[#3F3F46]">
              <button
                type="button"
                onClick={() => setExtraView('privacy')}
                className="hover:text-[#111111] hover:underline"
              >
                Privacy
              </button>
              <span aria-hidden="true">•</span>
              <button
                type="button"
                onClick={() => setExtraView('terms')}
                className="hover:text-[#111111] hover:underline"
              >
                Terms
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex min-h-[60px] flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-[#111111] bg-[#0369A1] text-sm font-bold text-white shadow-[2px_2px_0_#111111] lg:hidden"
              >
                ⚡
              </div>
              <h1 className="font-display text-lg font-bold uppercase tracking-tight text-[#111111] sm:text-xl">
                {pageTitle}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'dashboard' && (
                <div className="relative hidden md:block">
                  <Search
                    aria-hidden="true"
                    className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#3F3F46]"
                  />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Search 500+ assets..."
                    aria-label="Search 500+ assets"
                    className="neu-input w-48 py-1.5 pl-8 pr-3 text-xs font-bold"
                  />
                </div>
              )}

              <ConnectionBadge telemetry={connTelemetry} />

              {isAdmin ? (
                <>
                  <span className="inline-flex items-center gap-1 border-2 border-[#111111] bg-[#FDE047] px-2.5 py-1 text-[10px] font-black uppercase text-[#111111] shadow-[2px_2px_0px_#111111]">
                    ★ ADMIN • PRO UNLOCKED
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdminDrawerOpen(true)}
                    className="neu-btn inline-flex items-center gap-1 bg-[#0369A1] px-2.5 py-1 text-[10px] font-bold uppercase text-white lg:hidden"
                  >
                    <Sliders className="h-3 w-3" aria-hidden="true" />
                    <span>ADMIN PANEL</span>
                  </button>
                </>
              ) : isPro ? (
                <span className="inline-flex items-center gap-1 border-2 border-[#111111] bg-[#FDE047] px-2.5 py-1 text-[10px] font-bold uppercase text-[#111111] shadow-[2px_2px_0_#111111]">
                  <Crown className="h-3 w-3" aria-hidden="true" />
                  PRO
                </span>
              ) : userId ? (
                <span className="inline-flex items-center gap-1.5 border-2 border-[#111111] bg-[#FFFFFF] px-2.5 py-1 text-[10px] font-bold uppercase text-[#111111] shadow-[2px_2px_0_#111111]">
                  <span className="inline-block h-2 w-2 rounded-full border border-[#111111] bg-[#15803D]" />
                  <span className="max-w-[110px] truncate">
                    {userEmail ? userEmail.split('@')[0] : 'Member'}
                  </span>
                </span>
              ) : (
                flags.razorpay_billing && (
                  <button
                    type="button"
                    onClick={() => {
                      void initSupabase();
                      setProModalOpen(true);
                    }}
                    className="neu-btn inline-flex items-center gap-1 bg-[#FDE047] px-2.5 py-1 text-[11px] font-bold uppercase text-[#111111] lg:hidden"
                  >
                    <Crown className="h-3 w-3" aria-hidden="true" />
                    <span>Pro</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => {
                  void initSupabase();
                  setSettingsOpen(true);
                }}
                title="Theme & 2FA Settings"
                aria-label="Theme and 2FA Settings"
                className="neu-btn bg-[#FFFFFF] p-1.5 text-[#111111] lg:hidden"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              {!userId && (
                <button
                  type="button"
                  onClick={() => {
                    void initSupabase();
                    setAuthReason(undefined);
                    setAuthModalOpen(true);
                  }}
                  className="neu-btn bg-[#0369A1] px-3 py-1 text-[11px] font-bold uppercase text-white"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          <main className="mx-auto max-w-[1200px] px-6 py-6 lg:px-8 lg:py-8">
            <Suspense fallback={<PageSkeleton />}>
              {extraView === 'privacy' ? (
                <PrivacyPage onBackHome={() => navigateTab('dashboard')} />
              ) : extraView === 'terms' ? (
                <TermsPage onBackHome={() => navigateTab('dashboard')} />
              ) : extraView === 'not-found' ? (
                <NotFoundPage onBackToConverter={() => navigateTab('convert')} />
              ) : (
                <>
                  {activeTab === 'dashboard' && (
                    <DashboardPage
                      searchQuery={globalSearch}
                      odds={flags.crowd_odds_widget ? odds : []}
                      oddsLoading={flags.crowd_odds_widget ? oddsLoading : false}
                      onOpenPairChart={(sym) => {
                        setActiveSymbol(sym);
                        navigateTab('chart-ai');
                      }}
                      onConvertPair={(from, to) => {
                        setFromCode(from);
                        setToCode(to);
                        navigateTab('convert');
                      }}
                      onNavigateMarkets={() => navigateTab('markets')}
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
                  profile={profile}
                  onUnlockPro={openProUpgradeOrAdminInfo}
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
                  profile={profile}
                  onUnlockPro={openProUpgradeOrAdminInfo}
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
                  assetCatalog={assetCatalog}
                  timeframe={timeframe}
                  candles={candles}
                  latestCandle={latestCandle}
                  candlesLoading={candlesLoading}
                  ticker={tickers[activeSymbol]}
                  fiatRates={fiatRates}
                  telemetry={telemetry}
                  deskMode={deskMode}
                  deskState={deskState}
                  odds={flags.crowd_odds_widget ? odds : []}
                  oddsLoading={flags.crowd_odds_widget ? oddsLoading : false}
                  profile={profile}
                  accessToken={accessToken}
                  onSymbolChange={setActiveSymbol}
                  onTimeframeChange={setTimeframe}
                  onDeskModeChange={setDeskMode}
                  onRunDesk={() => void handleRunDesk()}
                  onOpenProModal={openProUpgradeOrAdminInfo}
                  onOpenAuth={(reason) => {
                    setAuthReason(reason);
                    setAuthModalOpen(true);
                  }}
                  onOpenCopilot={() => setCopilotOpen(true)}
                  onSaveReport={(r) => void handleSaveReport(r)}
                  savingReport={savingReport}
                  savedReportSuccess={savedReportSuccess}
                  playbookSectionRef={playbookSectionRef}
                />
              )}

              {activeTab === 'portfolio' && (
                <PortfolioPage
                  isSignedIn={Boolean(userId)}
                  profile={profile}
                  holdings={holdings}
                  tickers={tickers}
                  fiatRates={fiatRates}
                  assetCatalog={assetCatalog}
                  onRequireAuth={(reason) => {
                    setAuthReason(reason);
                    setAuthModalOpen(true);
                  }}
                  onUnlockPro={openProUpgradeOrAdminInfo}
                  onCreateHolding={async (input) => {
                    if (!userId) return;
                    if (
                      holdings.length >= 2 &&
                      !canUseFeature(profile, 'portfolio_tracker').allowed
                    ) {
                      openProUpgradeOrAdminInfo();
                      return;
                    }
                    const created = await createPortfolioHolding({
                      userId,
                      assetCode: input.assetCode,
                      assetCategory: input.assetCategory,
                      quantity: input.quantity,
                      avgBuyPriceUsd: input.avgBuyPriceUsd,
                      notes: input.notes,
                    });
                    if (created) {
                      setHoldings((prev) => [created, ...prev]);
                      notify.success(`${input.assetCode} added to Portfolio`);
                    }
                  }}
                  onDeleteHolding={(holding) => {
                    scheduleDelayedDelete({
                      key: `hold:${holding.id}`,
                      item: holding,
                      label: `${holding.asset_code} position`,
                      setList: setHoldings,
                      commitFn: deletePortfolioHolding,
                    });
                  }}
                />
              )}

              {activeTab === 'watchlist' && (
                <WatchlistPage
                  isSignedIn={Boolean(userId)}
                  profile={profile}
                  tickers={tickers}
                  cryptoCatalog={cryptoCatalog}
                  watchlist={watchlist}
                  alerts={alerts}
                  savedReports={savedReports}
                  onRequireAuth={(reason) => {
                    setAuthReason(reason);
                    setAuthModalOpen(true);
                  }}
                  onUnlockPro={openProUpgradeOrAdminInfo}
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
                  onCreateAlert={async ({
                    symbol,
                    targetPrice,
                    direction,
                    deliveryChannel,
                    webhookUrl,
                    telegramChatId,
                    cooldownMinutes,
                  }) => {
                    if (!userId) return;
                    const needsCloudPro = deliveryChannel !== 'in_app';
                    if (
                      needsCloudPro &&
                      !canUseFeature(profile, 'cloud_alerts').allowed
                    ) {
                      openProUpgradeOrAdminInfo();
                      return;
                    }
                    if (
                      alerts.length >= 2 &&
                      !canUseFeature(profile, 'unlimited_alerts').allowed
                    ) {
                      openProUpgradeOrAdminInfo();
                      return;
                    }
                    const created = await createPriceAlert({
                      userId,
                      symbol,
                      targetPrice,
                      direction,
                      deliveryChannel,
                      webhookUrl,
                      telegramChatId,
                      cooldownMinutes,
                    });
                    if (created) {
                      setAlerts((prev) => [created, ...prev]);
                      notify.success(
                        `Alert set for ${symbol} ${direction} $${targetPrice.toLocaleString()} (${deliveryChannel})`,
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
                </>
              )}
            </Suspense>

            <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E7] pt-4 text-[11px] font-bold text-[#52525B]">
              <span>
                NextRate AI • Informational &amp; educational market analytics only
              </span>
              <div className="flex items-center gap-4">
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    setExtraView('privacy');
                  }}
                  className="hover:text-[#111111] hover:underline"
                >
                  Privacy Policy
                </a>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    setExtraView('terms');
                  }}
                  className="hover:text-[#111111] hover:underline"
                >
                  Terms of Service
                </a>
              </div>
            </footer>
          </main>
        </div>
      </div>

      {/* Floating AI Copilot FAB */}
      {flags.ai_copilot_chat && (
        <button
          type="button"
          onClick={() => setCopilotOpen(true)}
          aria-label="Open AI Copilot"
          className="neu-btn fixed bottom-20 right-4 z-30 flex items-center gap-2 bg-[#FDE047] px-4 py-3 text-xs font-bold uppercase text-[#111111] lg:bottom-6 lg:right-6"
        >
          <Bot className="h-4 w-4" />
          <span className="hidden sm:inline">AI Copilot</span>
        </button>
      )}

      {/* Mobile Bottom Navigation */}
      <BottomGlassNav activeTab={activeTab} onSelectTab={navigateTab} />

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
              candles[candles.length - 1]?.close ??
              1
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
            isAdmin={isAdmin}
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

        {adminDrawerOpen && isAdmin && (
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
