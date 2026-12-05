import { useEffect, useState } from 'react';
import { Bookmark, Check, Clock, Sparkles, User } from 'lucide-react';
import type {
  BodyProfile,
  LookbookEntry,
  TryOnCritique,
  TryOnSelection,
  WardrobeItem,
} from '../types/wardrobe';
import { buildTryOnLoadingPlan, resolveTryOnItems } from '../utils/wardrobeRules';
import { requestVirtualTryOn, type TryOnVisualMode } from '../utils/apiClient';
import { GarmentVisual } from './GarmentVisual';

interface TryOnStudioViewProps {
  items: WardrobeItem[];
  profiles: BodyProfile[];
  selection: TryOnSelection;
  onChangeSelection: (next: TryOnSelection) => void;
  onSaveLookbook: (entry: LookbookEntry) => Promise<void>;
  onOpenProfiles: () => void;
}

interface SlotDrawerProps {
  title: string;
  hint?: string;
  options: WardrobeItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

function SingleSlotDrawer({ title, hint, options, selectedId, onSelect }: SlotDrawerProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {hint && <span className="text-[11px] text-gray-500">{hint}</span>}
      </div>

      <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`flex min-h-[78px] w-24 shrink-0 flex-col items-center justify-center rounded-2xl border px-2 text-center text-xs font-semibold transition-colors ${
            selectedId === null
              ? 'border-gray-900 bg-gray-900 text-white'
              : 'border-dashed border-gray-300 bg-[#FAFAFA] text-gray-600 hover:border-gray-400'
          }`}
        >
          <span>None</span>
          <span className="mt-0.5 text-[10px] font-normal opacity-75">Skip slot</span>
        </button>

        {options.map((item) => {
          const active = selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex w-28 shrink-0 flex-col overflow-hidden rounded-2xl border p-1.5 text-left transition-all ${
                active
                  ? 'border-[#7C3AED] bg-[#7C3AED]/5 ring-1 ring-[#7C3AED]'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              <GarmentVisual
                name={item.name}
                locker={item.locker}
                imageUrl={item.imageUrl}
                svgVariant={item.svgVariant}
                colorHex={item.colorHex}
                className="aspect-square w-full rounded-xl"
              />
              <p className="mt-1.5 truncate px-0.5 text-[11px] font-semibold text-gray-900">
                {item.name}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TryOnStudioView({
  items,
  profiles,
  selection,
  onChangeSelection,
  onSaveLookbook,
  onOpenProfiles,
}: TryOnStudioViewProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [visualMode, setVisualMode] = useState<TryOnVisualMode>('hf-diffusion');
  const [stageMessage, setStageMessage] = useState<string>(
    'Siap memadukan foto model dengan item pilihanmu secara otomatis.',
  );
  const [critique, setCritique] = useState<TryOnCritique | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [tryOnImageNotice, setTryOnImageNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  useEffect(() => {
    if (!isGenerating) {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  const topOptions = items.filter(
    (i) => i.locker === 'tops' || (i.locker === 'modest' && i.isOnePiece),
  );
  const outerOptions = items.filter((i) => i.locker === 'outerwear');
  const bottomOptions = items.filter((i) => i.locker === 'bottoms');
  const headwearOptions = items.filter(
    (i) => i.isHijabOrHeadwear || (i.locker === 'modest' && !i.isOnePiece),
  );
  const footwearOptions = items.filter((i) => i.locker === 'footwear');
  const accessoryOptions = items.filter(
    (i) => i.locker === 'accessories' && !i.isHijabOrHeadwear,
  );

  const resolved = resolveTryOnItems(selection, items, profiles);
  const isOnePieceSelected = Boolean(resolved.topOrOnePiece?.isOnePiece);

  const toggleAccessory = (id: string) => {
    const exists = selection.accessoryIds.includes(id);
    onChangeSelection({
      ...selection,
      accessoryIds: exists
        ? selection.accessoryIds.filter((a) => a !== id)
        : [...selection.accessoryIds, id],
    });
  };

  const handleGenerate = async () => {
    if (!resolved.profile) {
      setErrorMsg('Select or create a Body Profile first.');
      return;
    }
    if (!resolved.hasGarments) {
      setErrorMsg('Pick at least one garment or accessory to try on.');
      return;
    }

    const itemNames = resolved.selectedItems.map((i) => i.name).slice(0, 3).join(', ');
    setIsGenerating(true);
    setElapsedSeconds(0);
    setStageMessage(`Menganalisis warna kulit & ${itemNames}...`);
    setErrorMsg(null);
    setTryOnImageNotice(null);
    setSavedConfirmed(false);

    try {
      const payload = await requestVirtualTryOn(resolved.profile, resolved.selectedItems, {
        visualMode,
        onProgress: (stage) => setStageMessage(stage),
        onCritiqueReady: (readyCritique) => setCritique(readyCritique),
      });

      setCritique(payload.critique);
      setGeneratedImageUrl(payload.generatedImageUrl ?? null);
      if (payload.tryOnImageError) {
        setTryOnImageNotice(payload.tryOnImageError);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Virtual Try-On request failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveLookbook = async () => {
    if (!resolved.profile || !critique) return;
    const entry: LookbookEntry = {
      id: `look_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: resolved.profile.id,
      profileName: resolved.profile.name,
      itemIds: resolved.selectedItems.map((i) => i.id),
      selectedSummary: resolved.selectedItems.map((i) => i.name),
      generatedImageUrl,
      fallbackPreviewItems: resolved.selectedItems.map((i) => ({
        id: i.id,
        name: i.name,
        locker: i.locker,
        imageUrl: i.imageUrl,
        svgVariant: i.svgVariant,
        colorHex: i.colorHex,
      })),
      matchScore: critique.matchScore,
      skinToneHarmony: critique.skinToneHarmony,
      stylistAdvice: critique.stylistAdvice,
      createdAt: Date.now(),
    };
    await onSaveLookbook(entry);
    setSavedConfirmed(true);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left 7 Cols: Step-by-Step Slot Builder */}
      <section className="space-y-5 rounded-3xl border border-gray-200 bg-white p-5 sm:p-6 lg:col-span-7">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Mix &amp; Match Studio
          </h1>
          <p className="mt-0.5 text-xs text-gray-500">
            Layer pieces from any locker on yourself, Adek, or Bestie. Every slot can be set to None.
          </p>
        </div>

        {/* 1. Select Person / Model */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">1. Select Person / Model</h2>
            <button
              type="button"
              onClick={onOpenProfiles}
              className="text-xs font-semibold text-[#7C3AED] hover:underline"
            >
              + Add Model
            </button>
          </div>

          {profiles.length > 0 ? (
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {profiles.map((prof) => {
                const active = selection.profileId === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onChangeSelection({ ...selection, profileId: prof.id })}
                    className={`flex min-h-[72px] w-44 shrink-0 items-center gap-2.5 rounded-2xl border p-2 text-left transition-all ${
                      active
                        ? 'border-[#7C3AED] bg-[#7C3AED]/5 ring-1 ring-[#7C3AED]'
                        : 'border-gray-200 bg-[#FAFAFA] hover:border-gray-300'
                    }`}
                  >
                    <img
                      src={prof.photoDataUrl}
                      alt={prof.name}
                      referrerPolicy="no-referrer"
                      className="h-14 w-11 shrink-0 rounded-xl object-cover bg-white"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-gray-900">{prof.name}</p>
                      <p className="truncate text-[11px] text-gray-500">{prof.skinUndertone}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenProfiles}
              className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-300 bg-[#FAFAFA] text-xs font-semibold text-gray-700"
            >
              <User className="h-4 w-4" />
              <span>Add a full-body profile to get started</span>
            </button>
          )}
        </div>

        {/* 2. Inner / Top / One-Piece */}
        <SingleSlotDrawer
          title="2. Inner / Top / One-Piece"
          hint={isOnePieceSelected ? 'One-Piece active (Bottoms optional)' : 'Optional'}
          options={topOptions}
          selectedId={selection.topId}
          onSelect={(topId) => onChangeSelection({ ...selection, topId })}
        />

        {/* 3. Outerwear / Jacket */}
        <SingleSlotDrawer
          title="3. Outerwear / Jacket"
          hint="Hoodie, shell, blazer, or None"
          options={outerOptions}
          selectedId={selection.outerwearId}
          onSelect={(outerwearId) => onChangeSelection({ ...selection, outerwearId })}
        />

        {/* 4. Bottoms */}
        <SingleSlotDrawer
          title="4. Bottoms"
          hint={isOnePieceSelected ? 'Set None for Gamis / One-Piece' : 'Cargos, denim, skirt, or None'}
          options={bottomOptions}
          selectedId={selection.bottomId}
          onSelect={(bottomId) => onChangeSelection({ ...selection, bottomId })}
        />

        {/* 5. Hijab / Headwear */}
        <SingleSlotDrawer
          title="5. Hijab / Headwear"
          hint="Pashmina, cap, beanie, or None"
          options={headwearOptions}
          selectedId={selection.headwearId}
          onSelect={(headwearId) => onChangeSelection({ ...selection, headwearId })}
        />

        {/* 6. Footwear */}
        <SingleSlotDrawer
          title="6. Footwear"
          hint="Sneakers, loafers, boots, or None"
          options={footwearOptions}
          selectedId={selection.footwearId}
          onSelect={(footwearId) => onChangeSelection({ ...selection, footwearId })}
        />

        {/* 7. Accessories / Pernak-pernik (Multi-select + None) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">7. Accessories &amp; Extras</h3>
            <span className="text-[11px] text-gray-500">
              Multi-select ({selection.accessoryIds.length} active)
            </span>
          </div>

          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => onChangeSelection({ ...selection, accessoryIds: [] })}
              className={`flex min-h-[78px] w-24 shrink-0 flex-col items-center justify-center rounded-2xl border px-2 text-center text-xs font-semibold transition-colors ${
                selection.accessoryIds.length === 0
                  ? 'border-gray-900 bg-gray-900 text-white'
                  : 'border-dashed border-gray-300 bg-[#FAFAFA] text-gray-600 hover:border-gray-400'
              }`}
            >
              <span>None</span>
              <span className="mt-0.5 text-[10px] font-normal opacity-75">Clear extras</span>
            </button>

            {accessoryOptions.map((item) => {
              const active = selection.accessoryIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleAccessory(item.id)}
                  className={`flex w-28 shrink-0 flex-col overflow-hidden rounded-2xl border p-1.5 text-left transition-all ${
                    active
                      ? 'border-[#7C3AED] bg-[#7C3AED]/5 ring-1 ring-[#7C3AED]'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <GarmentVisual
                    name={item.name}
                    locker={item.locker}
                    imageUrl={item.imageUrl}
                    svgVariant={item.svgVariant}
                    colorHex={item.colorHex}
                    className="aspect-square w-full rounded-xl"
                  />
                  <p className="mt-1.5 truncate px-0.5 text-[11px] font-semibold text-gray-900">
                    {item.name}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Right 5 Cols: Preview Canvas + AI Try-On & Critique */}
      <aside className="space-y-5 lg:sticky lg:top-22 lg:col-span-5 lg:self-start">
        <div className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-900">Virtual Try-On Canvas</h2>
            <span className="font-mono text-xs text-gray-500 tabular-nums">
              {resolved.selectedItems.length} pieces
            </span>
          </div>

          {/* Visual Stage */}
          <div className="mt-4 overflow-hidden rounded-2xl bg-[#F6F6F7]">
            {isGenerating ? (() => {
              const loadingPlan = buildTryOnLoadingPlan(resolved.selectedItems, visualMode);
              const lowerMsg = stageMessage.toLowerCase();
              let activeStepIdx = 0;
              if (
                loadingPlan.steps.length >= 3 &&
                (lowerMsg.includes('tahap 2/2') ||
                  lowerMsg.includes('mengunci') ||
                  lowerMsg.includes('lapisan'))
              ) {
                activeStepIdx = loadingPlan.steps.length - 1;
              } else if (
                loadingPlan.steps.length >= 2 &&
                (lowerMsg.includes('tahap 1/') ||
                  lowerMsg.includes('memadukan') ||
                  lowerMsg.includes('segmentasi') ||
                  lowerMsg.includes('u2-net') ||
                  lowerMsg.includes('studio fit board') ||
                  lowerMsg.includes('qwen') ||
                  elapsedSeconds >= 2)
              ) {
                activeStepIdx = 1;
              }
              const stepRatio = (activeStepIdx + 0.45) / Math.max(1, loadingPlan.steps.length);
              const timeRatio = Math.min(0.92, elapsedSeconds / Math.max(2, loadingPlan.maxSeconds));
              const progressPercent = Math.min(
                94,
                Math.max(12, Math.round(Math.max(stepRatio * 75, timeRatio * 92))),
              );

              return (
                <div className="flex aspect-[3/4] flex-col items-center justify-center p-5 text-center sm:p-6">
                  <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200 border-t-[#7C3AED]" />
                  <p className="mt-4 text-sm font-semibold text-gray-900">
                    Memakaikan outfit ke {resolved.profile?.name ?? 'Model'}...
                  </p>

                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#7C3AED]" />
                    <span>{loadingPlan.etaLabel}</span>
                    <span aria-hidden="true" className="text-gray-300">·</span>
                    <span className="font-mono font-semibold text-gray-900">{elapsedSeconds}d</span>
                  </div>

                  <div className="mt-4 w-full max-w-xs space-y-2 text-left">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 tabular-nums">
                      <span>Progres</span>
                      <span>{progressPercent}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                      <div
                        className="h-full rounded-full bg-[#7C3AED] transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <p className="text-center text-[11px] leading-snug text-gray-600">
                      {stageMessage}
                    </p>
                  </div>

                  <ul className="mt-4 w-full max-w-xs space-y-1.5 rounded-2xl border border-gray-200 bg-white p-3 text-left">
                    {loadingPlan.steps.map((stepText, idx) => {
                      const done = idx < activeStepIdx;
                      const current = idx === activeStepIdx;
                      return (
                        <li
                          key={stepText}
                          className={`flex items-start gap-2 text-[11px] leading-snug ${
                            done
                              ? 'text-gray-400 line-through'
                              : current
                                ? 'font-semibold text-gray-900'
                                : 'text-gray-500'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                              done
                                ? 'bg-[#BEF264] text-gray-900'
                                : current
                                  ? 'bg-[#7C3AED] text-white'
                                  : 'bg-gray-100 text-gray-400'
                            }`}
                          >
                            {done ? <Check className="h-2.5 w-2.5" /> : idx + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words">{stepText}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })() : generatedImageUrl ? (
              <img
                src={generatedImageUrl}
                alt={`Virtual Try-On result for ${resolved.profile?.name ?? 'model'}`}
                referrerPolicy="no-referrer"
                className="aspect-[3/4] w-full bg-[#F6F6F7] object-contain"
              />
            ) : (
              <div className="grid grid-cols-2 items-start gap-3 p-3.5">
                <div className="overflow-hidden rounded-xl bg-white">
                  {resolved.profile ? (
                    <img
                      src={resolved.profile.photoDataUrl}
                      alt={resolved.profile.name}
                      referrerPolicy="no-referrer"
                      className="aspect-[3/4] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center text-xs text-gray-400">
                      No Model
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {resolved.selectedItems.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2">
                      {resolved.selectedItems.slice(0, 6).map((item) => (
                        <GarmentVisual
                          key={item.id}
                          name={item.name}
                          locker={item.locker}
                          imageUrl={item.imageUrl}
                          svgVariant={item.svgVariant}
                          colorHex={item.colorHex}
                          className="aspect-square w-full rounded-xl"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-xl bg-white p-3 text-center text-xs text-gray-400">
                      Pick garments on the left to preview layers.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-gray-200 bg-[#FAFAFA] p-1">
              <button
                type="button"
                onClick={() => setVisualMode('hf-diffusion')}
                className={`min-h-[42px] rounded-xl px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors ${
                  visualMode === 'hf-diffusion'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <span className="block">Qwen &amp; HF AI</span>
                <span className="block text-[9px] font-normal opacity-75">Hemat Kuota</span>
              </button>
              <button
                type="button"
                onClick={() => setVisualMode('local-pose')}
                className={`min-h-[42px] rounded-xl px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors ${
                  visualMode === 'local-pose'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <span className="block">Local Neural AI</span>
                <span className="block text-[9px] font-normal opacity-75">Unlimited</span>
              </button>
              <button
                type="button"
                onClick={() => setVisualMode('studio-board')}
                className={`min-h-[42px] rounded-xl px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors ${
                  visualMode === 'studio-board'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <span className="block">Studio Board</span>
                <span className="block text-[9px] font-normal opacity-75">Unlimited</span>
              </button>
            </div>
            <p className="px-1 text-[11px] text-gray-500">
              {visualMode === 'hf-diffusion'
                ? '1-Pass 4-step cloud Qwen AI hemat kuota · otomatis pindah ke Local Unlimited jika kuota IP habis.'
                : visualMode === 'local-pose'
                  ? 'Berjalan 100% di perangkat (U2-Net + MediaPipe) · Unlimited tanpa batas kuota harian.'
                  : 'Kolase Studio Fit Board instan · Unlimited tanpa internet maupun kuota.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !resolved.profile || !resolved.hasGarments}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 py-3 text-sm font-semibold text-white transition-transform hover:bg-[#6D28D9] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isGenerating ? 'Styling Outfit...' : 'Generate Try-On & Critique'}</span>
          </button>

          {errorMsg && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {tryOnImageNotice && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {tryOnImageNotice}
            </div>
          )}

          {/* AI Fashion Critique & Match Score Output */}
          {critique && (
            <div className="mt-5 space-y-4 border-t border-gray-100 pt-5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600">Outfit Match Score</span>
                  <span className="font-mono text-lg font-bold text-gray-900 tabular-nums">
                    {critique.matchScore}%
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-[#BEF264] transition-all duration-500"
                    style={{ width: `${critique.matchScore}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#FAFAFA] p-3.5">
                <p className="text-xs font-semibold text-gray-900">Skin-Tone &amp; Color Harmony</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  {critique.skinToneHarmony}
                </p>
              </div>

              <div className="rounded-2xl bg-[#FAFAFA] p-3.5">
                <p className="text-xs font-semibold text-gray-900">AI Stylist Advice</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-700">
                  {critique.stylistAdvice}
                </p>
              </div>

              <button
                type="button"
                onClick={handleSaveLookbook}
                disabled={savedConfirmed}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#BEF264] px-4 py-2.5 text-sm font-semibold text-[#111827] transition-transform hover:bg-[#A3E635] active:scale-[0.98] disabled:opacity-75"
              >
                {savedConfirmed ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Saved to Lookbook</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" />
                    <span>Save to Lookbook</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
