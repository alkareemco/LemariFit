import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Check, Sparkles, Upload, X } from 'lucide-react';
import {
  AESTHETIC_TAGS,
  LOCKERS,
  MATERIAL_PATTERN_TAGS,
  getSubCategoriesForLocker,
} from '../data/taxonomy';
import type { LockerCategory, WardrobeItem, WarmthLevel } from '../types/wardrobe';
import { fileToCompressedDataUrl, splitDataUrl } from '../utils/imageUtils';
import { requestGarmentScan } from '../utils/apiClient';
import { localScanConfidenceHint } from '../utils/localGarmentScan';
import {
  createValidatedWardrobeItem,
  normalizeLockerCategory,
  normalizeWarmthLevel,
} from '../utils/wardrobeRules';

interface ScanItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveItem: (item: WardrobeItem) => Promise<void>;
}

const SCAN_STATUS_MESSAGES = [
  'Analyzing fabric texture...',
  'Detecting silhouette & cut...',
  'Extracting color palette...',
  'Assigning wardrobe locker...',
];

export function ScanItemModal({ isOpen, onClose, onSaveItem }: ScanItemModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanElapsed, setScanElapsed] = useState(0);
  const [statusIndex, setStatusIndex] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [scanSourceNote, setScanSourceNote] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [locker, setLocker] = useState<LockerCategory>('tops');
  const [subCategory, setSubCategory] = useState(getSubCategoriesForLocker('tops')[0]);
  const [useCustomSub, setUseCustomSub] = useState(false);
  const [customSub, setCustomSub] = useState('');
  const [colorPalette, setColorPalette] = useState('Neutral Charcoal');
  const [colorHex, setColorHex] = useState('#1F2937');
  const [materialPattern, setMaterialPattern] = useState('Heavyweight Cotton');
  const [aesthetics, setAesthetics] = useState<string[]>(['Streetwear']);
  const [warmthLevel, setWarmthLevel] = useState<WarmthLevel>('medium');
  const [customLabel, setCustomLabel] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isScanning) {
      setScanElapsed(0);
      return;
    }
    const statusTimer = window.setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % SCAN_STATUS_MESSAGES.length);
    }, 900);
    const elapsedTimer = window.setInterval(() => {
      setScanElapsed((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearInterval(statusTimer);
      window.clearInterval(elapsedTimer);
    };
  }, [isScanning]);

  if (!isOpen) return null;

  const resetForm = () => {
    setPreviewUrl('');
    setIsScanning(false);
    setScanError(null);
    setScanSuccess(false);
    setScanSourceNote(null);
    setName('');
    setLocker('tops');
    setSubCategory(getSubCategoriesForLocker('tops')[0]);
    setUseCustomSub(false);
    setCustomSub('');
    setColorPalette('Neutral Charcoal');
    setColorHex('#1F2937');
    setMaterialPattern('Heavyweight Cotton');
    setAesthetics(['Streetwear']);
    setWarmthLevel('medium');
    setCustomLabel('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setScanSuccess(false);

    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1024, 0.86);
      setPreviewUrl(dataUrl);
      await runGeminiScan(dataUrl);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to load selected image.');
    }
  };

  const runGeminiScan = async (dataUrl: string) => {
    const parsed = splitDataUrl(dataUrl);
    if (!parsed) return;

    setIsScanning(true);
    setStatusIndex(0);
    setScanError(null);
    setScanSourceNote(null);

    try {
      const payload = await requestGarmentScan(
        parsed.base64,
        parsed.mimeType,
      );

      const detectedLocker = normalizeLockerCategory(payload.main_category || payload.sub_category || 'tops');
      const allowedSubs = getSubCategoriesForLocker(detectedLocker);
      const detectedSub = payload.sub_category?.trim() || allowedSubs[0];

      setName(payload.item_name || detectedSub);
      setLocker(detectedLocker);

      if (allowedSubs.includes(detectedSub)) {
        setSubCategory(detectedSub);
        setUseCustomSub(false);
      } else {
        setUseCustomSub(true);
        setCustomSub(detectedSub);
      }

      if (payload.color_palette) setColorPalette(payload.color_palette);
      if (payload.color_hex && /^#[0-9A-Fa-f]{6}$/.test(payload.color_hex)) {
        setColorHex(payload.color_hex);
      }
      if (payload.pattern_material) setMaterialPattern(payload.pattern_material);
      if (Array.isArray(payload.aesthetic_vibe) && payload.aesthetic_vibe.length > 0) {
        setAesthetics(payload.aesthetic_vibe.slice(0, 3));
      }
      if (payload.warmth_level) {
        setWarmthLevel(normalizeWarmthLevel(payload.warmth_level));
      }
      setScanSuccess(true);
      setScanSourceNote(
        payload.source === 'gemini'
          ? 'Cloud AI scan berhasil — cek & simpan ke locker.'
          : localScanConfidenceHint(payload),
      );
    } catch (err) {
      setScanError(
        err instanceof Error
          ? `${err.message} Tag manual di bawah tetap bisa.`
          : 'Auto-scan gagal. Tag manual di bawah.',
      );
      if (!name) setName('My Scanned Piece');
    } finally {
      setIsScanning(false);
    }
  };

  const toggleAesthetic = (tag: string) => {
    setAesthetics((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 4),
    );
  };

  const handleLockerChange = (nextLocker: LockerCategory) => {
    setLocker(nextLocker);
    const subs = getSubCategoriesForLocker(nextLocker);
    setSubCategory(subs[0]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const chosenSub = useCustomSub ? customSub : subCategory;
      const newItem = createValidatedWardrobeItem({
        name: name || chosenSub,
        locker,
        subCategory: chosenSub,
        colorPalette,
        colorHex,
        materialPattern,
        aesthetics,
        warmthLevel,
        imageUrl: previewUrl || undefined,
        customLabel,
      });
      await onSaveItem(newItem);
      handleClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-gray-200 bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div>
            <h2 id="scan-modal-title" className="text-lg font-bold text-gray-900">
              AI Wardrobe Scanner
            </h2>
            <p className="text-xs text-gray-500">
              Foto barang → auto-tag warna & locker. Scan lokal gratis tanpa batas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close scanner modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Capture / Upload Zone with Laser Reticle */}
          <div className="relative overflow-hidden rounded-2xl border border-gray-200 bg-[#FAFAFA]">
            {previewUrl ? (
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-gray-100">
                <img
                  src={previewUrl}
                  alt="Scanned garment preview"
                  className="h-full w-full object-contain"
                />
                {isScanning && (
                  <div className="absolute inset-0 bg-gray-950/45 backdrop-blur-[1px]">
                    <div className="scan-beam absolute inset-x-4 h-1 rounded-full bg-[#BEF264] shadow-[0_0_16px_#BEF264]" />
                    <div className="absolute inset-4 rounded-xl border-2 border-[#BEF264]/70" />
                    <div className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-1.5 px-4">
                      <span className="rounded-lg bg-gray-950/90 px-3.5 py-2 text-xs font-semibold text-[#BEF264]">
                        {SCAN_STATUS_MESSAGES[statusIndex]}
                      </span>
                      <span className="rounded-md bg-gray-950/80 px-2.5 py-0.5 font-mono text-[10px] text-white/90 tabular-nums">
                        Estimasi ±2–5 dtk · {scanElapsed}d
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#BEF264] text-gray-900">
                  <Camera className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-gray-900">
                  Snap or Upload a Piece
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Works on flat-lays, hangers, or single item photos.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-gray-200 bg-white p-3">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-gray-900 px-4 py-2 text-xs font-semibold text-white transition-transform hover:bg-gray-800 active:scale-95">
                <Camera className="h-4 w-4" />
                <span>Take Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-900 transition-transform hover:bg-gray-50 active:scale-95">
                <Upload className="h-4 w-4" />
                <span>Choose from Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {scanSuccess && (
            <div className="flex items-start gap-2 rounded-xl border border-lime-300 bg-[#BEF264]/35 px-3.5 py-2.5 text-xs font-semibold text-gray-900">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#3F6212]" />
              <span>
                {scanSourceNote ||
                  'AI sudah menandai item ini. Cek tag di bawah lalu simpan ke locker.'}
              </span>
            </div>
          )}

          {scanError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {scanError}
            </div>
          )}

          {/* Classification & Override Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="scan-item-name" className="block text-xs font-semibold text-gray-700">
                Item Name
              </label>
              <input
                id="scan-item-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Washed Olive Gorpcore Shell"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="scan-locker" className="block text-xs font-semibold text-gray-700">
                Assign Locker
              </label>
              <select
                id="scan-locker"
                value={locker}
                onChange={(e) => handleLockerChange(e.target.value as LockerCategory)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
              >
                {LOCKERS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="scan-subcategory" className="block text-xs font-semibold text-gray-700">
                  Sub-Category
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomSub((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#3F6212] hover:underline"
                >
                  {useCustomSub ? 'Pick from list' : 'Custom type'}
                </button>
              </div>
              {useCustomSub ? (
                <input
                  id="scan-subcategory"
                  type="text"
                  value={customSub}
                  onChange={(e) => setCustomSub(e.target.value)}
                  placeholder="Type custom category..."
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
                />
              ) : (
                <select
                  id="scan-subcategory"
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
                >
                  {getSubCategoriesForLocker(locker).map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label htmlFor="scan-color" className="block text-xs font-semibold text-gray-700">
                Color Palette
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Color swatch"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  className="h-[44px] w-[44px] cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
                />
                <input
                  id="scan-color"
                  type="text"
                  value={colorPalette}
                  onChange={(e) => setColorPalette(e.target.value)}
                  placeholder="e.g., Cream Ivory"
                  className="min-h-[44px] flex-1 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="scan-material" className="block text-xs font-semibold text-gray-700">
                Material / Pattern
              </label>
              <input
                id="scan-material"
                list="material-options"
                type="text"
                value={materialPattern}
                onChange={(e) => setMaterialPattern(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
              />
              <datalist id="material-options">
                {MATERIAL_PATTERN_TAGS.map((mat) => (
                  <option key={mat} value={mat} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="scan-warmth" className="block text-xs font-semibold text-gray-700">
                Warmth Level
              </label>
              <select
                id="scan-warmth"
                value={warmthLevel}
                onChange={(e) => setWarmthLevel(e.target.value as WarmthLevel)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
              >
                <option value="light">Light / Breathable</option>
                <option value="medium">Medium / All-Day</option>
                <option value="warm">Warm / Heavyweight</option>
              </select>
            </div>

            <div>
              <label htmlFor="scan-custom-label" className="block text-xs font-semibold text-gray-700">
                Custom Note (Optional)
              </label>
              <input
                id="scan-custom-label"
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g., Borrowed from Kakak"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 focus:border-[#3F6212] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-700">Aesthetic Vibes</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {AESTHETIC_TAGS.map((tag) => {
                const active = aesthetics.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleAesthetic(tag)}
                    className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-200 bg-[#FAFAFA] text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || isScanning}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gray-900 px-5 py-2 text-sm font-semibold text-white transition-transform hover:bg-gray-800 active:scale-95 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>{isSaving ? 'Saving...' : 'Save to Locker'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
