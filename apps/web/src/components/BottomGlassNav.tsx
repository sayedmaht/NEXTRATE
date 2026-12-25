import {
  ArrowLeftRight,
  Bookmark,
  Briefcase,
  CandlestickChart,
  LayoutDashboard,
  TrendingUp,
} from 'lucide-react';

export type NavTab =
  | 'dashboard'
  | 'convert'
  | 'markets'
  | 'chart-ai'
  | 'portfolio'
  | 'watchlist';

interface BottomGlassNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'convert', label: 'Convert', icon: ArrowLeftRight },
  { id: 'markets', label: 'Markets', icon: TrendingUp },
  { id: 'chart-ai', label: 'Chart', icon: CandlestickChart },
  { id: 'portfolio', label: 'Portf', icon: Briefcase },
  { id: 'watchlist', label: 'Alerts', icon: Bookmark },
];

export function BottomGlassNav({
  activeTab,
  onSelectTab,
}: BottomGlassNavProps) {
  return (
    <nav
      aria-label="Mobile Navigation"
      className="safe-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-[#1A1A1A] bg-[#FFFFFF] px-1 pt-1.5 lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around gap-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-1 flex-col items-center gap-0.5 border-2 px-1 py-1.5 text-[9px] font-bold uppercase tracking-tight transition ${
                active
                  ? 'border-[#1A1A1A] bg-[#FDE047] text-[#1A1A1A] shadow-[2px_2px_0_#111111]'
                  : 'border-transparent text-[#52525B] hover:text-[#1A1A1A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
