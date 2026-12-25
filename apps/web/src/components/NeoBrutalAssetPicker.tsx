import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { AssetCatalogItem, AssetCategory } from '@nextrate/shared';
import { ChevronDown, Search, Star, X } from 'lucide-react';

interface NeoBrutalAssetPickerProps {
  label?: string;
  selectedCode: string;
  assets: AssetCatalogItem[];
  onSelect: (code: string) => void;
}

type FilterTab = 'all' | 'crypto' | 'fiat' | 'metal' | 'pinned';

const PINNED_STORAGE_KEY = 'nextrate_pinned_assets_v2';
const RECENT_STORAGE_KEY = 'nextrate_recent_assets_v2';
const POPULAR_CODES = ['USD', 'INR', 'EUR', 'GBP', 'AED', 'BTC', 'ETH', 'SOL', 'XAU'];
const PAGE_SIZE = 60;

function loadStoredCodes(key: string, fallback: string[]): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

function saveStoredCodes(key: string, codes: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(codes));
  } catch {
    // Ignore storage quota errors
  }
}

function formatUsdCompact(price: number | null): string {
  if (price === null || !Number.isFinite(price)) return '—';
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 1) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }
  if (price >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  return `$${price.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')}`;
}

function categoryBadgeStyle(category: AssetCategory): string {
  switch (category) {
    case 'crypto':
      return 'bg-[#B8FF00] text-[#06070A]';
    case 'fiat':
      return 'bg-[#38BDF8] text-[#06070A]';
    case 'metal':
      return 'bg-[#FFB800] text-[#06070A]';
  }
}

interface AssetRowProps {
  item: AssetCatalogItem;
  isSelected: boolean;
  isHighlighted: boolean;
  isPinned: boolean;
  onSelect: (code: string) => void;
  onTogglePin: (code: string) => void;
  onHover: () => void;
  setRowRef: (el: HTMLDivElement | null) => void;
}

function AssetRow({
  item,
  isSelected,
  isHighlighted,
  isPinned,
  onSelect,
  onTogglePin,
  onHover,
  setRowRef,
}: AssetRowProps) {
  const prevPriceRef = useRef<number | null>(item.priceUsd);
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    if (
      item.category === 'crypto' &&
      item.priceUsd !== null &&
      prevPriceRef.current !== null &&
      item.priceUsd !== prevPriceRef.current
    ) {
      setPulsing(true);
      const t = setTimeout(() => setPulsing(false), 300);
      prevPriceRef.current = item.priceUsd;
      return () => clearTimeout(t);
    }
    prevPriceRef.current = item.priceUsd;
  }, [item.priceUsd, item.category]);

  const pct = item.change24h;
  const hasChange = typeof pct === 'number' && Number.isFinite(pct);
  const isUp = (pct ?? 0) >= 0;

  return (
    <div
      ref={setRowRef}
      role="option"
      aria-selected={isSelected}
      tabIndex={-1}
      onMouseEnter={onHover}
      onClick={() => onSelect(item.code)}
      className={`flex cursor-pointer items-center justify-between gap-2 rounded-[4px] border-2 px-3 py-2.5 transition-all duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
        isSelected
          ? 'border-[#B8FF00] bg-[#161D2B] shadow-[4px_4px_0px_#B8FF00]'
          : isHighlighted
            ? '-translate-x-[2px] -translate-y-[2px] border-[#F4F4F5] bg-[#1A2030] shadow-[4px_4px_0px_#38BDF8]'
            : pulsing
              ? 'border-[#38BDF8] bg-[#131722]'
              : 'border-[#232A3B] bg-[#131722] hover:-translate-x-[2px] hover:-translate-y-[2px] hover:border-[#F4F4F5] hover:bg-[#1A2030] hover:shadow-[4px_4px_0px_#38BDF8]'
      }`}
    >
      {/* Left: Square Emblem + Ticker + Category + Name */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border-2 border-[#F4F4F5] bg-[#0B0D12] text-xs font-extrabold text-[#F4F4F5]">
          {item.countryFlag ?? item.symbolChar}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-extrabold tracking-tight text-[#F4F4F5]">
              {item.code}
            </span>
            <span
              className={`rounded-[3px] border-[1.5px] border-[#06070A] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase leading-none ${categoryBadgeStyle(item.category)}`}
            >
              {item.category}
            </span>
            {isSelected && (
              <span className="rounded-[3px] border border-[#06070A] bg-[#B8FF00] px-1 py-0.5 font-mono text-[9px] font-bold text-[#06070A]">
                [ACTIVE]
              </span>
            )}
          </div>
          <div className="truncate text-[11px] font-medium text-[#94A3B8]">
            {item.name}
          </div>
        </div>
      </div>

      {/* Right: Live Price + 24h Delta + Star */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="text-right tabular-nums">
          <div
            className={`text-xs font-bold transition-colors ${
              pulsing ? 'text-[#B8FF00]' : 'text-[#F4F4F5]'
            }`}
          >
            {formatUsdCompact(item.priceUsd)}
          </div>
          {hasChange ? (
            <div
              className={`mt-0.5 inline-block rounded-[3px] border border-[#06070A] px-1 py-0.5 text-[10px] font-extrabold leading-none text-[#06070A] ${
                isUp ? 'bg-[#10B981]' : 'bg-[#F43F5E]'
              }`}
            >
              {isUp ? '+' : ''}
              {pct!.toFixed(2)}%
            </div>
          ) : (
            <div className="mt-0.5 text-[10px] font-bold text-[#64748B]">
              FX SPOT
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(item.code);
          }}
          aria-label={isPinned ? `Unpin ${item.code}` : `Pin ${item.code}`}
          className={`flex h-7 w-7 items-center justify-center rounded-[4px] border-2 transition ${
            isPinned
              ? 'border-[#FFB800] bg-[#FFB800] text-[#06070A]'
              : 'border-[#2A3142] bg-[#0B0D12] text-[#64748B] hover:border-[#F4F4F5] hover:text-[#F4F4F5]'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
}

export function NeoBrutalAssetPicker({
  label,
  selectedCode,
  assets,
  onSelect,
}: NeoBrutalAssetPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [pinnedCodes, setPinnedCodes] = useState<string[]>(() =>
    loadStoredCodes(PINNED_STORAGE_KEY, ['BTC', 'ETH', 'SOL', 'USD', 'INR', 'XAU']),
  );
  const [recentCodes, setRecentCodes] = useState<string[]>(() =>
    loadStoredCodes(RECENT_STORAGE_KEY, ['BTC', 'INR', 'USD', 'ETH']),
  );

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);

  const selectedItem = useMemo(
    () =>
      assets.find((a) => a.code === selectedCode.toUpperCase()) ?? {
        code: selectedCode,
        name: selectedCode,
        category: 'fiat' as const,
        symbolChar: selectedCode.slice(0, 2),
        priceUsd: null,
        change24h: null,
        keywords: '',
      },
    [assets, selectedCode],
  );

  const pinnedSet = useMemo(() => new Set(pinnedCodes), [pinnedCodes]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    return assets.filter((item) => {
      if (activeTab === 'pinned' && !pinnedSet.has(item.code)) return false;
      if (
        activeTab !== 'all' &&
        activeTab !== 'pinned' &&
        item.category !== activeTab
      ) {
        return false;
      }

      if (tokens.length === 0) return true;
      const haystack = `${item.code.toLowerCase()} ${item.name.toLowerCase()} ${item.symbolChar.toLowerCase()} ${item.keywords}`;
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [assets, activeTab, pinnedSet, search]);

  const visibleAssets = useMemo(
    () => filteredAssets.slice(0, visibleLimit),
    [filteredAssets, visibleLimit],
  );

  // Reset visible pagination and focus search on open
  useEffect(() => {
    if (open) {
      setVisibleLimit(PAGE_SIZE);
      setHighlightedIndex(0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  // Reset pagination when search/tab changes
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
    setHighlightedIndex(0);
  }, [search, activeTab]);

  // Close on click outside + Escape
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleGlobalKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleGlobalKey);
    };
  }, [open]);

  // IntersectionObserver incremental pagination for 60fps scrolling
  useEffect(() => {
    if (!open || !loadMoreRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          visibleLimit < filteredAssets.length
        ) {
          setVisibleLimit((prev) => prev + PAGE_SIZE);
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [open, visibleLimit, filteredAssets.length]);

  const togglePin = useCallback((code: string) => {
    setPinnedCodes((prev) => {
      const next = prev.includes(code)
        ? prev.filter((c) => c !== code)
        : [code, ...prev];
      saveStoredCodes(PINNED_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleSelectAsset = useCallback(
    (code: string) => {
      onSelect(code);
      setRecentCodes((prev) => {
        const next = [code, ...prev.filter((c) => c !== code)].slice(0, 4);
        saveStoredCodes(RECENT_STORAGE_KEY, next);
        return next;
      });
      setOpen(false);
    },
    [onSelect],
  );

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.min(visibleAssets.length - 1, prev + 1);
        rowRefs.current[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.max(0, prev - 1);
        rowRefs.current[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'Enter' && visibleAssets[highlightedIndex]) {
      e.preventDefault();
      handleSelectAsset(visibleAssets[highlightedIndex].code);
    }
  };

  const quickChips = useMemo(() => {
    const merged = Array.from(new Set([...recentCodes, ...POPULAR_CODES]));
    const available = new Set(assets.map((a) => a.code));
    return merged.filter((code) => available.has(code)).slice(0, 11);
  }, [recentCodes, assets]);

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'ALL' },
    { id: 'crypto', label: 'CRYPTO' },
    { id: 'fiat', label: 'FIAT' },
    { id: 'metal', label: 'METALS' },
    { id: 'pinned', label: '★ PINNED' },
  ];

  return (
    <div ref={wrapperRef} className="relative" onKeyDown={handleKeyDown}>
      {/* Tactile Mechanical Trigger Button */}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label ?? `Select currency (${selectedItem.code})`}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2.5 rounded-[4px] border-2 border-[#F4F4F5] bg-[#131722] px-3 py-2 text-left text-[#F4F4F5] shadow-[4px_4px_0px_#B8FF00] transition-transform duration-100 ease-out hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0px_#B8FF00] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none sm:min-w-[235px]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border-2 border-[#F4F4F5] bg-[#0B0D12] text-xs font-extrabold text-[#F4F4F5]">
            {selectedItem.countryFlag ?? selectedItem.symbolChar}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-extrabold tracking-tight text-[#F4F4F5]">
                {selectedItem.code}
              </span>
              <span
                className={`rounded-[3px] border border-[#06070A] px-1 py-0.5 font-mono text-[9px] font-bold uppercase leading-none ${categoryBadgeStyle(selectedItem.category)}`}
              >
                {selectedItem.category}
              </span>
            </div>
            <div className="truncate text-[11px] font-medium text-[#94A3B8]">
              {selectedItem.name}
            </div>
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#B8FF00] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Desktop Popover + Mobile Bottom Sheet */}
      {open && (
        <>
          {/* Mobile backdrop */}
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/70 sm:hidden"
          />

          <div
            role="listbox"
            aria-label="Asset Selector"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col rounded-t-[4px] border-2 border-[#F4F4F5] bg-[#0B0D12] text-[#F4F4F5] shadow-[0_-6px_0px_#000000] transition-all duration-150 sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-[calc(100%+10px)] sm:max-h-[540px] sm:w-[420px] sm:rounded-[4px] sm:shadow-[6px_6px_0px_#000000]"
          >
            {/* Sticky Header Bar */}
            <div className="flex items-center justify-between border-b-2 border-[#2A3142] bg-[#0B0D12] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#F4F4F5]">
                  SELECT ASSET // {assets.length} LIVE
                </span>
                <span className="rounded-[3px] border border-[#06070A] bg-[#B8FF00] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#06070A] tabular-nums">
                  {filteredAssets.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-[4px] border-2 border-[#F4F4F5] bg-[#131722] px-2 py-0.5 font-mono text-[10px] font-bold text-[#F4F4F5] shadow-[2px_2px_0px_#000000] transition-transform duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                [ESC]
              </button>
            </div>

            {/* Sticky Search + Tabs + Quick Chips */}
            <div className="space-y-2.5 border-b-2 border-[#2A3142] bg-[#0B0D12] p-3">
              {/* Brutalist Search Input */}
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search BTC, INR, Gold, Sol, Dubai..."
                  className="w-full rounded-[4px] border-2 border-[#F4F4F5] bg-[#131722] py-2 pl-9 pr-8 text-xs font-bold text-[#F4F4F5] placeholder-[#64748B] transition focus:shadow-[4px_4px_0px_#B8FF00] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2 rounded-[3px] p-0.5 text-[#94A3B8] hover:text-[#F4F4F5]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Category Filter Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`rounded-[4px] border-2 px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase transition ${
                        active
                          ? 'border-[#06070A] bg-[#B8FF00] text-[#06070A] shadow-[3px_3px_0px_#000000]'
                          : 'border-[#2A3142] bg-[#131722] text-[#94A3B8] hover:border-[#F4F4F5] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick-Pick Popular & Recent Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {quickChips.map((code) => {
                  const active = code === selectedCode.toUpperCase();
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => handleSelectAsset(code)}
                      className={`shrink-0 rounded-[4px] border px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                        active
                          ? 'border-[#B8FF00] bg-[#B8FF00] text-[#06070A]'
                          : 'border-[#2A3142] bg-[#131722] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Live Asset Rows (Lenis protected) */}
            <div
              data-lenis-prevent
              className="safe-bottom-nav flex-1 space-y-2 overflow-y-auto p-3"
            >
              {visibleAssets.length === 0 ? (
                <div className="rounded-[4px] border-2 border-dashed border-[#2A3142] bg-[#131722] p-6 text-center">
                  <p className="font-mono text-xs font-bold uppercase text-[#F4F4F5]">
                    NO ASSET MATCHED &ldquo;{search}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setActiveTab('all');
                    }}
                    className="mt-3 rounded-[4px] border-2 border-[#06070A] bg-[#B8FF00] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#06070A] shadow-[3px_3px_0px_#000000]"
                  >
                    [RESET SEARCH]
                  </button>
                </div>
              ) : (
                <>
                  {visibleAssets.map((item, idx) => (
                    <AssetRow
                      key={item.code}
                      item={item}
                      isSelected={item.code === selectedCode.toUpperCase()}
                      isHighlighted={idx === highlightedIndex}
                      isPinned={pinnedSet.has(item.code)}
                      onSelect={handleSelectAsset}
                      onTogglePin={togglePin}
                      onHover={() => setHighlightedIndex(idx)}
                      setRowRef={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                    />
                  ))}
                  {visibleLimit < filteredAssets.length && (
                    <div
                      ref={loadMoreRef}
                      className="py-2 text-center font-mono text-[10px] font-bold uppercase text-[#64748B]"
                    >
                      Loading more ({visibleLimit}/{filteredAssets.length})…
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
