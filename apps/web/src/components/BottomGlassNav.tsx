import {
  ArrowLeftRight,
  Bookmark,
  CandlestickChart,
  TrendingUp,
} from 'lucide-react';

export type NavTab = 'convert' | 'markets' | 'chart-ai' | 'watchlist';

interface BottomGlassNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof ArrowLeftRight;
}> = [
  { id: 'convert', label: 'Convert', icon: ArrowLeftRight },
  { id: 'markets', label: 'Markets', icon: TrendingUp },
  { id: 'chart-ai', label: 'Chart & AI', icon: CandlestickChart },
  { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
];

export function BottomGlassNav({
  activeTab,
  onSelectTab,
}: BottomGlassNavProps) {
  return (
    <nav
      aria-label="Mobile Navigation"
      className="safe-bottom-nav fixed inset-x-0 bottom-0 z-40 px-4 pt-2 lg:hidden"
    >
      <div className="glass-pill mx-auto flex max-w-md items-center justify-around rounded-2xl px-2 py-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition ${
                active
                  ? 'bg-sky-500/15 text-sky-300 shadow-[inset_0_1px_0_rgba(56,189,248,0.25)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
