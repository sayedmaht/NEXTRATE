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
const POPULAR_CODES = [
  'USD',
  'INR',
  'EUR',
  'GBP',
  'AED',
  'BTC',
  'ETH',
  'SOL',
  'XAU',
];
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
      return 'bg-[#FDE047] text-[#111111]';
    case 'fiat':
      return 'bg-[#BAE6FD] text-[#111111]';
    case 'metal':
      return 'bg-[#FED7AA] text-[#111111]';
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
          ? 'border-[#0095FF] bg-[#EFF6FF] shadow-[4px_4px_0px_#111111]'
          : isHighlighted
            ? '-translate-x-[2px] -translate-y-[2px] border-[#111111] bg-[#FFFBEB] shadow-[4px_4px_0px_#0095FF]'
            : pulsing
              ? 'border-[#0095FF] bg-[#FFFFFF]'
              : 'border-[#E4E4E7] bg-[#FFFFFF] hover:-translate-x-[2px] hover:-translate-y-[2px] hover:border-[#111111] hover:bg-[#FFFBEB] hover:shadow-[4px_4px_0px_#0095FF]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border-2 border-[#111111] bg-[#F7F6F2] text-xs font-extrabold text-[#111111]">
          {item.countryFlag ?? item.symbolChar}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-extrabold tracking-tight text-[#111111]">
              {item.code}
            </span>
            <span
              className={`rounded-[3px] border border-[#111111] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase leading-none ${categoryBadgeStyle(item.category)}`}
            >
              {item.category}
            </span>
            {isSelected && (
              <span className="rounded-[3px] border border-[#111111] bg-[#0369A1] px-1 py-0.5 font-mono text-[9px] font-bold text-[#FFFFFF]">
                [ACTIVE]
              </span>
            )}
          </div>
          <div className="truncate text-[11px] font-medium text-[#3F3F46]">
            {item.name}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="text-right tabular-nums">
          <div
            className={`text-xs font-bold transition-colors ${
              pulsing ? 'text-[#0369A1]' : 'text-[#111111]'
            }`}
          >
            {formatUsdCompact(item.priceUsd)}
          </div>
          {hasChange ? (
            <div
              className={`mt-0.5 inline-block rounded-[3px] border border-[#111111] px-1 py-0.5 text-[10px] font-extrabold leading-none ${
                isUp
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'bg-[#FFE4E6] text-[#991B1B]'
              }`}
            >
              {isUp ? '+' : ''}
              {pct!.toFixed(2)}%
            </div>
          ) : (
            <div className="mt-0.5 text-[10px] font-bold text-[#52525B]">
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
              ? 'border-[#111111] bg-[#FDE047] text-[#111111]'
              : 'border-[#E4E4E7] bg-[#F7F6F2] text-[#52525B] hover:border-[#111111] hover:text-[#111111]'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} aria-hidden="true" />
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
    loadStoredCodes(PINNED_STORAGE_KEY, [
      'BTC',
      'ETH',
      'SOL',
      'USD',
      'INR',
      'XAU',
    ]),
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

  useEffect(() => {
    if (open) {
      setVisibleLimit(PAGE_SIZE);
      setHighlightedIndex(0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
    setHighlightedIndex(0);
  }, [search, activeTab]);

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
      {/* Light Neo-Brutalist Trigger Button */}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label ?? `Select currency (${selectedItem.code})`}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2.5 rounded-[4px] border-2 border-[#111111] bg-[#FFFFFF] px-3 py-2 text-left text-[#111111] shadow-[4px_4px_0px_#111111] transition-transform duration-100 ease-out hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0px_#0095FF] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none sm:min-w-[235px]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border-2 border-[#111111] bg-[#F7F6F2] text-xs font-extrabold text-[#111111]">
            {selectedItem.countryFlag ?? selectedItem.symbolChar}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-extrabold tracking-tight text-[#111111]">
                {selectedItem.code}
              </span>
              <span
                className={`rounded-[3px] border border-[#111111] px-1 py-0.5 font-mono text-[9px] font-bold uppercase leading-none ${categoryBadgeStyle(selectedItem.category)}`}
              >
                {selectedItem.category}
              </span>
            </div>
            <div className="truncate text-[11px] font-medium text-[#52525B]">
              {selectedItem.name}
            </div>
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#111111] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Light Neo-Brutalist Desktop Popover / Mobile Bottom Sheet */}
      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/45 sm:hidden"
          />

          <div
            role="listbox"
            aria-label="Asset Selector"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col rounded-t-[4px] border-2 border-[#111111] bg-[#FFFFFF] text-[#111111] shadow-[0_-6px_0px_#111111] transition-all duration-150 sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-[calc(100%+10px)] sm:max-h-[540px] sm:w-[420px] sm:rounded-[4px] sm:shadow-[6px_6px_0px_#111111]"
          >
            {/* Sticky Header Bar */}
            <div className="flex items-center justify-between border-b-2 border-[#111111] bg-[#F7F6F2] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                  SELECT ASSET // {assets.length} LIVE
                </span>
                <span className="rounded-[3px] border border-[#111111] bg-[#FDE047] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111111] tabular-nums">
                  {filteredAssets.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-[4px] border-2 border-[#111111] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold text-[#111111] shadow-[2px_2px_0px_#111111] transition-transform duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                [ESC]
              </button>
            </div>

            {/* Sticky Search + Tabs + Quick Chips */}
            <div className="space-y-2.5 border-b border-[#E4E4E7] bg-[#F7F6F2] p-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search BTC, INR, Gold, Sol, Dubai..."
                  className="w-full rounded-[4px] border-2 border-[#111111] bg-[#FFFFFF] py-2 pl-9 pr-8 text-xs font-bold text-[#111111] placeholder-[#71717A] transition focus:shadow-[4px_4px_0px_#0095FF] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2 rounded-[3px] p-0.5 text-[#52525B] hover:text-[#111111]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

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
                          ? 'border-[#111111] bg-[#0369A1] text-[#FFFFFF] shadow-[3px_3px_0px_#111111]'
                          : 'border-[#E4E4E7] bg-[#FFFFFF] text-[#52525B] hover:border-[#111111] hover:text-[#111111]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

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
                          ? 'border-[#111111] bg-[#FDE047] text-[#111111]'
                          : 'border-[#E4E4E7] bg-[#FFFFFF] text-[#52525B] hover:border-[#0095FF] hover:text-[#111111]'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              data-lenis-prevent
              className="safe-bottom-nav flex-1 space-y-2 overflow-y-auto bg-[#FFFFFF] p-3"
            >
              {visibleAssets.length === 0 ? (
                <div className="rounded-[4px] border-2 border-dashed border-[#E4E4E7] bg-[#F7F6F2] p-6 text-center">
                  <p className="font-mono text-xs font-bold uppercase text-[#111111]">
                    NO ASSET MATCHED &ldquo;{search}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setActiveTab('all');
                    }}
                    className="mt-3 rounded-[4px] border-2 border-[#111111] bg-[#FDE047] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#111111] shadow-[3px_3px_0px_#111111]"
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
                      className="py-2 text-center font-mono text-[10px] font-bold uppercase text-[#52525B]"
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
