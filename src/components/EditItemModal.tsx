import { useState, type FormEvent } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  AESTHETIC_TAGS,
  LOCKERS,
  MATERIAL_PATTERN_TAGS,
  getSubCategoriesForLocker,
} from '../data/taxonomy';
import type { LockerCategory, WardrobeItem, WarmthLevel } from '../types/wardrobe';
import { inferItemFlags } from '../utils/wardrobeRules';

interface EditItemModalProps {
  item: WardrobeItem | null;
  onClose: () => void;
  onSave: (updated: WardrobeItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function EditItemModal({ item, onClose, onSave, onDelete }: EditItemModalProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [locker, setLocker] = useState<LockerCategory>(item?.locker ?? 'tops');
  const [subCategory, setSubCategory] = useState(item?.subCategory ?? '');
  const [customMode, setCustomMode] = useState(
    item ? !getSubCategoriesForLocker(item.locker).includes(item.subCategory) : false,
  );
  const [colorPalette, setColorPalette] = useState(item?.colorPalette ?? '');
  const [colorHex, setColorHex] = useState(item?.colorHex ?? '#111827');
  const [materialPattern, setMaterialPattern] = useState(item?.materialPattern ?? '');
  const [aesthetics, setAesthetics] = useState<string[]>(item?.aesthetics ?? []);
  const [warmthLevel, setWarmthLevel] = useState<WarmthLevel>(item?.warmthLevel ?? 'medium');
  const [customLabel, setCustomLabel] = useState(item?.customLabel ?? '');
  const [isBusy, setIsBusy] = useState(false);

  if (!item) return null;

  const subOptions = getSubCategoriesForLocker(locker);

  const handleLockerSwitch = (nextLocker: LockerCategory) => {
    setLocker(nextLocker);
    const nextSubs = getSubCategoriesForLocker(nextLocker);
    if (!customMode && !nextSubs.includes(subCategory)) {
      setSubCategory(nextSubs[0]);
    }
  };

  const toggleAesthetic = (tag: string) => {
    setAesthetics((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 4),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    try {
      const cleanSub = subCategory.trim() || subOptions[0];
      const flags = inferItemFlags(locker, cleanSub);
      await onSave({
        ...item,
        name: name.trim() || cleanSub,
        locker,
        subCategory: cleanSub,
        colorPalette: colorPalette.trim() || 'Neutral',
        colorHex,
        materialPattern: materialPattern.trim() || 'Cotton',
        aesthetics: aesthetics.length > 0 ? aesthetics : ['Streetwear'],
        warmthLevel,
        customLabel: customLabel.trim() || undefined,
        isOnePiece: flags.isOnePiece,
        isHijabOrHeadwear: flags.isHijabOrHeadwear,
      });
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    setIsBusy(true);
    try {
      await onDelete(item.id);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-item-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-gray-200 bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h2 id="edit-item-title" className="text-lg font-bold text-gray-900">
              Edit &amp; Move Locker
            </h2>
            <p className="text-xs text-gray-500">
              Reassign locker, customize category, or update aesthetic tags.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="edit-name" className="block text-xs font-semibold text-gray-700">
              Item Name
            </label>
            <input
              id="edit-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-locker" className="block text-xs font-semibold text-gray-700">
                Locker Category
              </label>
              <select
                id="edit-locker"
                value={locker}
                onChange={(e) => handleLockerSwitch(e.target.value as LockerCategory)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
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
                <label htmlFor="edit-sub" className="block text-xs font-semibold text-gray-700">
                  Sub-Category
                </label>
                <button
                  type="button"
                  onClick={() => setCustomMode((p) => !p)}
                  className="text-[11px] font-semibold text-[#7C3AED] hover:underline"
                >
                  {customMode ? 'Use presets' : 'Custom category'}
                </button>
              </div>
              {customMode ? (
                <input
                  id="edit-sub"
                  type="text"
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  placeholder="Enter custom category"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                />
              ) : (
                <select
                  id="edit-sub"
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                >
                  {subOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label htmlFor="edit-color" className="block text-xs font-semibold text-gray-700">
                Color Palette
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Edit color swatch"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  className="h-[44px] w-[44px] cursor-pointer rounded-xl border border-gray-200 p-1"
                />
                <input
                  id="edit-color"
                  type="text"
                  value={colorPalette}
                  onChange={(e) => setColorPalette(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl border border-gray-200 px-3 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-material" className="block text-xs font-semibold text-gray-700">
                Material / Pattern
              </label>
              <input
                id="edit-material"
                list="edit-material-list"
                type="text"
                value={materialPattern}
                onChange={(e) => setMaterialPattern(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
              />
              <datalist id="edit-material-list">
                {MATERIAL_PATTERN_TAGS.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="edit-warmth" className="block text-xs font-semibold text-gray-700">
                Warmth Level
              </label>
              <select
                id="edit-warmth"
                value={warmthLevel}
                onChange={(e) => setWarmthLevel(e.target.value as WarmthLevel)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
              >
                <option value="light">Light / Breathable</option>
                <option value="medium">Medium / All-Day</option>
                <option value="warm">Warm / Heavyweight</option>
              </select>
            </div>

            <div>
              <label htmlFor="edit-custom-label" className="block text-xs font-semibold text-gray-700">
                Custom Label
              </label>
              <input
                id="edit-custom-label"
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Optional custom tag"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-700">Aesthetic Tags</p>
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={handleDelete}
              disabled={isBusy}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Piece</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-5 py-2 text-sm font-semibold text-white hover:bg-[#6D28D9]"
              >
                <Check className="h-4 w-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
