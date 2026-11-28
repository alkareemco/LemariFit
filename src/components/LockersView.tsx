import { useMemo, useState } from 'react';
import { BookOpen, Camera, Pencil, Search, X } from 'lucide-react';
import { AESTHETIC_TAGS, LOCKERS, searchTaxonomy } from '../data/taxonomy';
import type { LockerCategory, WardrobeItem } from '../types/wardrobe';
import { filterWardrobeItems } from '../utils/wardrobeRules';
import { GarmentVisual } from './GarmentVisual';

interface LockersViewProps {
  items: WardrobeItem[];
  onOpenScan: () => void;
  onEditItem: (item: WardrobeItem) => void;
}

export function LockersView({ items, onOpenScan, onEditItem }: LockersViewProps) {
  const [activeLocker, setActiveLocker] = useState<LockerCategory | 'all'>('all');
  const [aestheticFilter, setAestheticFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showTaxonomy, setShowTaxonomy] = useState(false);

  const countsByLocker = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const l of LOCKERS) counts[l.id] = 0;
    for (const item of items) {
      counts[item.locker] = (counts[item.locker] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(
    () => filterWardrobeItems(items, activeLocker, aestheticFilter, searchQuery),
    [items, activeLocker, aestheticFilter, searchQuery],
  );

  const taxonomyMatches = useMemo(() => searchTaxonomy(searchQuery), [searchQuery]);

  return (
    <div className="space-y-5">
      {/* Header + Search Bar */}
      <div className="flex flex-col gap-4 rounded-3xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Wardrobe Lockers</h1>
            <p className="mt-0.5 text-xs text-gray-500">
              Auto-sorted by AI scanner · Tap any piece to move lockers or customize tags.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTaxonomy((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-gray-200 bg-[#FAFAFA] px-3.5 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-100 whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-4 w-4" />
              <span>{showTaxonomy ? 'Hide Lexicon' : 'Style Lexicon'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenScan}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#BEF264] px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#A3E635] active:scale-95 whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4" />
              <span>Scan Piece</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search pieces, fabrics (corduroy, crinkle), or vibes (gorpcore, skena)..."
            aria-label="Search wardrobe lockers"
            className="min-h-[44px] w-full rounded-xl border border-gray-200 bg-[#FAFAFA] pl-10 pr-10 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#7C3AED] focus:bg-white focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Locker Category Segmented Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label="Locker categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeLocker === 'all'}
            onClick={() => setActiveLocker('all')}
            className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeLocker === 'all'
                ? 'bg-gray-900 text-white'
                : 'bg-[#FAFAFA] text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            All <span className="ml-1 font-mono tabular-nums opacity-75">{countsByLocker.all}</span>
          </button>

          {LOCKERS.map((locker) => (
            <button
              key={locker.id}
              type="button"
              role="tab"
              aria-selected={activeLocker === locker.id}
              onClick={() => setActiveLocker(locker.id)}
              className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeLocker === locker.id
                  ? 'bg-gray-900 text-white'
                  : 'bg-[#FAFAFA] text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`}
            >
              {locker.shortLabel}{' '}
              <span className="ml-1 font-mono tabular-nums opacity-75">
                {countsByLocker[locker.id] ?? 0}
              </span>
            </button>
          ))}
        </div>

        {/* Aesthetic Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setAestheticFilter('all')}
            className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              aestheticFilter === 'all'
                ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED]'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            All Vibes
          </button>
          {AESTHETIC_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setAestheticFilter(tag)}
              className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                aestheticFilter === tag
                  ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED]'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Expandable Searchable Fashion Lexicon Drawer */}
      {showTaxonomy && (
        <section className="rounded-3xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                Built-In Fashion Lexicon ({taxonomyMatches.length} silhouettes)
              </h2>
              <p className="text-xs text-gray-500">
                Global streetwear, modest wear, and micro-trend taxonomy supported by auto-tagging.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTaxonomy(false)}
              className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-gray-600 hover:bg-gray-100"
            >
              Close
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LOCKERS.map((locker) => (
              <div key={locker.id} className="rounded-2xl bg-[#F6F6F7] p-3.5">
                <p className="text-xs font-semibold text-gray-900">{locker.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  {locker.subCategories.join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bento Wardrobe Grid */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-gray-200 bg-white p-3 transition-colors hover:border-gray-300"
            >
              <div>
                <GarmentVisual
                  name={item.name}
                  locker={item.locker}
                  imageUrl={item.imageUrl}
                  svgVariant={item.svgVariant}
                  colorHex={item.colorHex}
                  className="aspect-square w-full rounded-xl"
                />

                <div className="mt-3">
                  <p className="truncate text-sm font-semibold text-gray-900">{item.name}</p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {item.subCategory} · {item.materialPattern}
                  </p>
                  <p className="mt-1 truncate text-[11px] font-medium text-gray-400">
                    {item.aesthetics.join(' · ')}
                    {item.customLabel ? ` · ${item.customLabel}` : ''}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5">
                <span className="text-[11px] font-medium text-gray-500 capitalize">
                  {item.warmthLevel}
                </span>

                <button
                  type="button"
                  onClick={() => onEditItem(item)}
                  aria-label={`Edit or move ${item.name}`}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit / Move</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="text-base font-semibold text-gray-900">No items match this filter</p>
          <p className="mt-1 text-xs text-gray-500">
            Try clearing your search or scan a new piece straight into this locker.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveLocker('all');
                setAestheticFilter('all');
                setSearchQuery('');
              }}
              className="min-h-[44px] rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenScan}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9]"
            >
              <Camera className="h-4 w-4" />
              <span>Scan Piece</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
