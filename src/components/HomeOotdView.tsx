import { ArrowRight, Camera, RefreshCw, Shirt, Sparkles, Users } from 'lucide-react';
import type { BodyProfile, LookbookEntry, OotdRecommendation, WardrobeItem } from '../types/wardrobe';
import { GarmentVisual } from './GarmentVisual';

interface HomeOotdViewProps {
  ootd: OotdRecommendation;
  itemsCount: number;
  profilesCount: number;
  lookbookCount: number;
  recentLookbook: LookbookEntry[];
  activeProfile: BodyProfile | null;
  hasDemoData: boolean;
  onShuffleOotd: () => void;
  onTryOotd: () => void;
  onOpenScan: () => void;
  onOpenLockers: () => void;
  onOpenProfiles: () => void;
  onClearDemoData: () => void;
  onRestoreDemoData: () => void;
}

export function HomeOotdView({
  ootd,
  itemsCount,
  profilesCount,
  lookbookCount,
  recentLookbook,
  activeProfile,
  hasDemoData,
  onShuffleOotd,
  onTryOotd,
  onOpenScan,
  onOpenLockers,
  onOpenProfiles,
  onClearDemoData,
  onRestoreDemoData,
}: HomeOotdViewProps) {
  const ootdPieces: Array<{ slot: string; item: WardrobeItem }> = [];
  if (ootd.top) ootdPieces.push({ slot: ootd.top.isOnePiece ? 'One-Piece' : 'Top', item: ootd.top });
  if (ootd.outerwear) ootdPieces.push({ slot: 'Outerwear', item: ootd.outerwear });
  if (ootd.bottom) ootdPieces.push({ slot: 'Bottoms', item: ootd.bottom });
  if (ootd.headwear) ootdPieces.push({ slot: 'Hijab / Head', item: ootd.headwear });
  if (ootd.footwear) ootdPieces.push({ slot: 'Footwear', item: ootd.footwear });
  if (ootd.accessory) ootdPieces.push({ slot: 'Accessory', item: ootd.accessory });

  return (
    <div className="space-y-6">
      {/* Main Bento Grid: Dominant OOTD Anchor + Quick Studio Rail */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Dominant Focal Anchor: Today's OOTD Engine */}
        <section
          aria-labelledby="ootd-heading"
          className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-500">
              <span>Today&apos;s OOTD</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{ootd.dateKey}</span>
              <span aria-hidden="true">·</span>
              <span>{ootd.dominantVibe}</span>
              <span aria-hidden="true">·</span>
              <span className="rounded-md bg-[#BEF264]/50 px-1.5 py-0.5 font-semibold text-[#3F6212]">
                AI generatif Leffa
              </span>
            </div>

            <button
              type="button"
              onClick={onShuffleOotd}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F4F4F5] px-3.5 py-2 text-xs font-semibold text-gray-900 transition-transform hover:bg-gray-200 active:scale-95 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Shuffle Today&apos;s Fit</span>
            </button>
          </div>

          <h1
            id="ootd-heading"
            className="mt-2.5 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
          >
            {ootd.headline}
          </h1>

          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-gray-600">
            {ootd.rationale}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onTryOotd}
              disabled={ootdPieces.length === 0}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:bg-gray-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-4 w-4 text-[#BEF264]" />
              <span>Coba Fit Realistis</span>
            </button>

            <button
              type="button"
              onClick={onOpenScan}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#BEF264] px-5 py-2.5 text-sm font-semibold text-[#111827] transition-transform hover:bg-[#A3E635] active:scale-95 whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4" />
              <span>Scan Piece</span>
            </button>
          </div>

          {ootdPieces.length > 0 ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {ootdPieces.map(({ slot, item }) => (
                <div
                  key={`${slot}_${item.id}`}
                  className="group overflow-hidden rounded-2xl bg-[#F6F6F7] p-2.5"
                >
                  <GarmentVisual
                    name={item.name}
                    locker={item.locker}
                    imageUrl={item.imageUrl}
                    svgVariant={item.svgVariant}
                    colorHex={item.colorHex}
                    className="aspect-[4/3] w-full rounded-xl"
                  />
                  <div className="mt-2 px-0.5">
                    <p className="text-[11px] font-medium text-gray-500">{slot}</p>
                    <p className="truncate text-sm font-semibold text-gray-900">{item.name}</p>
                    <p className="truncate text-xs text-gray-500">
                      {item.colorPalette} · {item.materialPattern}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed border-gray-300 bg-[#FAFAFA] p-6 text-center">
              <p className="text-sm font-medium text-gray-700">
                Your wardrobe lockers are currently empty.
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Scan your first piece or restore the demo collection to unlock daily OOTD pairings.
              </p>
            </div>
          )}
        </section>

        {/* Right Rail: Quick Stats + Active Try-On Model */}
        <aside className="flex flex-col gap-5 lg:col-span-4">
          <div className="rounded-3xl border border-gray-200 bg-white p-5">
            <h2 className="text-base font-semibold text-gray-900">Wardrobe Pulse</h2>
            <div className="mt-3.5 grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onOpenLockers}
                className="flex min-h-[68px] flex-col justify-between rounded-2xl bg-[#F6F6F7] p-3 text-left transition-colors hover:bg-gray-200/70"
              >
                <Shirt className="h-4 w-4 text-gray-600" />
                <div>
                  <p className="font-mono text-xl font-semibold text-gray-900 tabular-nums">
                    {itemsCount}
                  </p>
                  <p className="text-xs text-gray-500">Items</p>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenProfiles}
                className="flex min-h-[68px] flex-col justify-between rounded-2xl bg-[#F6F6F7] p-3 text-left transition-colors hover:bg-gray-200/70"
              >
                <Users className="h-4 w-4 text-gray-600" />
                <div>
                  <p className="font-mono text-xl font-semibold text-gray-900 tabular-nums">
                    {profilesCount}
                  </p>
                  <p className="text-xs text-gray-500">Models</p>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenProfiles}
                className="flex min-h-[68px] flex-col justify-between rounded-2xl bg-[#F6F6F7] p-3 text-left transition-colors hover:bg-gray-200/70"
              >
                <Sparkles className="h-4 w-4 text-[#3F6212]" />
                <div>
                  <p className="font-mono text-xl font-semibold text-gray-900 tabular-nums">
                    {lookbookCount}
                  </p>
                  <p className="text-xs text-gray-500">Looks</p>
                </div>
              </button>
            </div>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-gray-900">Active Try-On Model</h2>
              <button
                type="button"
                onClick={onOpenProfiles}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#3F6212] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Manage</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {activeProfile ? (
              <div className="mt-3.5 flex items-center gap-3.5">
                <img
                  src={activeProfile.photoDataUrl}
                  alt={activeProfile.name}
                  referrerPolicy="no-referrer"
                  className="h-24 w-18 shrink-0 rounded-2xl object-cover bg-[#F4F4F5]"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">
                    {activeProfile.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {activeProfile.skinUndertone}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {activeProfile.stylePreference}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-gray-500">
                No body profile yet. Add yours or a friend&apos;s photo in Profiles to try fits on.
              </p>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3.5 text-xs text-gray-500">
              <span>{hasDemoData ? 'Demo collection active' : 'Custom wardrobe active'}</span>
              {hasDemoData ? (
                <button
                  type="button"
                  onClick={onClearDemoData}
                  className="min-h-[36px] font-semibold text-gray-700 hover:text-red-600 whitespace-nowrap"
                >
                  Clear Demo Data
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRestoreDemoData}
                  className="min-h-[36px] font-semibold text-[#3F6212] hover:underline whitespace-nowrap"
                >
                  Restore Demo Data
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Recent Saved Lookbook Strip */}
      {recentLookbook.length > 0 && (
        <section className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-900">Recent Saved Looks</h2>
            <button
              type="button"
              onClick={onOpenProfiles}
              className="text-xs font-semibold text-[#3F6212] hover:underline whitespace-nowrap"
            >
              View Lookbook
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentLookbook.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-3 rounded-2xl bg-[#F6F6F7] p-3"
              >
                {entry.generatedImageUrl ? (
                  <img
                    src={entry.generatedImageUrl}
                    alt={`Lookbook fit for ${entry.profileName}`}
                    referrerPolicy="no-referrer"
                    className="h-20 w-16 rounded-xl object-cover bg-white"
                  />
                ) : (
                  <div className="flex h-20 w-16 items-center justify-center rounded-xl bg-white font-mono text-sm font-bold text-gray-900 tabular-nums">
                    {entry.matchScore}%
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-gray-500">
                    {entry.profileName} ·{' '}
                    <span className="font-mono font-semibold text-gray-900 tabular-nums">
                      {entry.matchScore}% Match
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-gray-900">
                    {entry.selectedSummary.join(' + ')}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-gray-600">{entry.stylistAdvice}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
