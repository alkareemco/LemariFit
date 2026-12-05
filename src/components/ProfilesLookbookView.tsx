import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { DEMO_PROFILE } from '../data/seedData';
import { SKIN_UNDERTONES } from '../data/taxonomy';
import type { BodyProfile, LookbookEntry } from '../types/wardrobe';
import { standardizeAvatarToStudioLook } from '../utils/avatarStandardizer';
import type { AvatarPoseValidationResult } from '../utils/avatarValidation';
import { harmonizeAvatarPoseWithCloudAi } from '../utils/hfTryOn';
import { fileToCompressedDataUrl } from '../utils/imageUtils';
import { validateFullBodyAvatarFromDataUrl } from '../utils/localBodyTryOn';
import { validateBodyProfileInput } from '../utils/wardrobeRules';
import { GarmentVisual } from './GarmentVisual';

interface ProfilesLookbookViewProps {
  profiles: BodyProfile[];
  lookbook: LookbookEntry[];
  onSaveProfile: (profile: BodyProfile) => Promise<void>;
  onUpdateProfile: (profile: BodyProfile) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onDeleteLookbook: (id: string) => Promise<void>;
  onSelectForTryOn: (profileId: string) => void;
}

export function ProfilesLookbookView({
  profiles,
  lookbook,
  onSaveProfile,
  onUpdateProfile,
  onDeleteProfile,
  onDeleteLookbook,
  onSelectForTryOn,
}: ProfilesLookbookViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [originalPhotoDataUrl, setOriginalPhotoDataUrl] = useState('');
  const [studioPhotoDataUrl, setStudioPhotoDataUrl] = useState('');
  const [photoVariant, setPhotoVariant] = useState<'studio' | 'original' | 'ai-pose'>('studio');

  const [skinUndertone, setSkinUndertone] = useState(SKIN_UNDERTONES[0]);
  const [stylePreference, setStylePreference] = useState('Streetwear & Clean Girl');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isValidatingPhoto, setIsValidatingPhoto] = useState(false);
  const [isStandardizingPhoto, setIsStandardizingPhoto] = useState(false);
  const [standardizeStage, setStandardizeStage] = useState<string>('');
  const [isHarmonizingPoseAi, setIsHarmonizingPoseAi] = useState(false);
  const [poseHarmonizeNotice, setPoseHarmonizeNotice] = useState<string | null>(null);
  const [avatarValidation, setAvatarValidation] = useState<AvatarPoseValidationResult | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [standardizingProfileId, setStandardizingProfileId] = useState<string | null>(null);
  const [cardNotice, setCardNotice] = useState<string | null>(null);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setAvatarValidation(null);
    setPoseHarmonizeNotice(null);
    setStandardizeStage('');
    setIsValidatingPhoto(true);
    try {
      const compressed = await fileToCompressedDataUrl(file, 1024, 0.86);
      const check = await validateFullBodyAvatarFromDataUrl(compressed);
      setAvatarValidation(check);
      if (!check.valid) {
        setPhotoDataUrl('');
        setOriginalPhotoDataUrl('');
        setStudioPhotoDataUrl('');
        setFormError(
          check.reason ||
            'Foto ditolak: Foto harus full-body (kepala sampai kaki) seperti foto demo. Silakan foto atau upload ulang.',
        );
      } else {
        setOriginalPhotoDataUrl(compressed);
        setPhotoDataUrl(compressed);
        setIsValidatingPhoto(false);
        setIsStandardizingPhoto(true);
        setStandardizeStage('Menyamakan background studio & postur ala Alya...');

        const standardized = await standardizeAvatarToStudioLook(compressed, (stage) =>
          setStandardizeStage(stage),
        );
        setStudioPhotoDataUrl(standardized.dataUrl);
        setPhotoDataUrl(standardized.dataUrl);
        setPhotoVariant('studio');
        if (standardized.usedSegmentation) {
          setPoseHarmonizeNotice(
            standardized.straightenedDeg > 0
              ? `Studio & postur tegak (±${standardized.straightenedDeg}°) disamakan otomatis 100% lokal ala Alya.`
              : 'Background & pencahayaan studio disamakan otomatis 100% lokal ala Alya.',
          );
        }
      }
    } catch (err) {
      setPhotoDataUrl('');
      setOriginalPhotoDataUrl('');
      setStudioPhotoDataUrl('');
      setFormError(err instanceof Error ? err.message : 'Failed to load profile photo.');
    } finally {
      setIsValidatingPhoto(false);
      setIsStandardizingPhoto(false);
      setStandardizeStage('');
    }
  };

  const handleSelectVariant = (variant: 'studio' | 'original') => {
    if (variant === 'original' && originalPhotoDataUrl) {
      setPhotoDataUrl(originalPhotoDataUrl);
      setPhotoVariant('original');
    } else if (variant === 'studio' && studioPhotoDataUrl) {
      setPhotoDataUrl(studioPhotoDataUrl);
      setPhotoVariant('studio');
    }
  };

  const handleHarmonizePoseAi = async () => {
    const sourcePhoto = originalPhotoDataUrl || photoDataUrl;
    if (!sourcePhoto || isHarmonizingPoseAi || isStandardizingPhoto || isValidatingPhoto) return;

    setPoseHarmonizeNotice(null);
    setFormError(null);
    setIsHarmonizingPoseAi(true);
    setStandardizeStage('Menyiapkan Pose AI (Qwen AnyPose)...');
    try {
      const harmonizedUrl = await harmonizeAvatarPoseWithCloudAi(
        sourcePhoto,
        DEMO_PROFILE.photoDataUrl,
        (stage) => setStandardizeStage(stage),
      );
      setStudioPhotoDataUrl(harmonizedUrl);
      setPhotoDataUrl(harmonizedUrl);
      setPhotoVariant('ai-pose');
      setPoseHarmonizeNotice(
        'Pose berdiri & studio berhasil disamakan dengan AI seperti foto Alya.',
      );
    } catch (err) {
      setPoseHarmonizeNotice(
        err instanceof Error
          ? err.message
          : 'Pose AI Cloud sedang sibuk — foto Avatar tetap rapi memakai Standar Studio Lokal.',
      );
    } finally {
      setIsHarmonizingPoseAi(false);
      setStandardizeStage('');
    }
  };

  const handleStandardizeSavedProfile = async (prof: BodyProfile) => {
    if (prof.isDemo || standardizingProfileId) return;
    setStandardizingProfileId(prof.id);
    setCardNotice(null);
    try {
      const standardized = await standardizeAvatarToStudioLook(prof.photoDataUrl);
      await onUpdateProfile({
        ...prof,
        photoDataUrl: standardized.dataUrl,
      });
      setCardNotice(`Avatar ${prof.name} berhasil disamakan ke studio seragam ala Alya.`);
    } catch (err) {
      setCardNotice(
        err instanceof Error
          ? err.message
          : `Gagal menyamakan background avatar ${prof.name}.`,
      );
    } finally {
      setStandardizingProfileId(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isValidatingPhoto || isStandardizingPhoto || isHarmonizingPoseAi) {
      setFormError('Tunggu proses scan & standardisasi studio selesai.');
      return;
    }
    if (avatarValidation && !avatarValidation.valid) {
      setFormError(avatarValidation.reason || 'Foto avatar wajib full-body dari kepala sampai kaki.');
      return;
    }
    const check = validateBodyProfileInput({
      name,
      photoDataUrl,
      skinUndertone,
      stylePreference,
    });
    if (!check.valid) {
      setFormError(check.error || 'Please complete required fields.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveProfile({
        id: `profile_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        photoDataUrl,
        skinUndertone,
        stylePreference: stylePreference.trim() || 'Versatile',
        notes: notes.trim() || undefined,
        isDemo: false,
        createdAt: Date.now(),
      });
      setName('');
      setPhotoDataUrl('');
      setOriginalPhotoDataUrl('');
      setStudioPhotoDataUrl('');
      setPhotoVariant('studio');
      setPoseHarmonizeNotice(null);
      setNotes('');
      setFormError(null);
      setAvatarValidation(null);
      setShowAddForm(false);
    } finally {
      setIsSaving(false);
    }
  };

  const isBusyPhoto = isValidatingPhoto || isStandardizingPhoto || isHarmonizingPoseAi;

  return (
    <div className="space-y-8">
      {/* Multi-Subject Body Profile Manager */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-gray-200 bg-white p-5 sm:p-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">
              People &amp; Body Profiles
            </h1>
            <p className="mt-0.5 text-xs text-gray-500">
              Upload foto full-body — background studio, lantai kayu, &amp; postur tegak otomatis disamakan seragam ala Alya.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-transform hover:bg-[#6D28D9] active:scale-95 whitespace-nowrap shrink-0"
          >
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{showAddForm ? 'Close Form' : 'Add Person'}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-6"
          >
            <h2 className="text-base font-semibold text-gray-900">New Full-Body Model</h2>
            <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-12">
              <div className="md:col-span-4">
                <div className="relative flex aspect-[3/4] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-[#FAFAFA]">
                  {photoDataUrl ? (
                    <img
                      src={photoDataUrl}
                      alt="Profile preview"
                      className="h-full w-full object-contain bg-[#F6F6F7]"
                    />
                  ) : (
                    <div className="p-4 text-center">
                      <Camera className="mx-auto h-7 w-7 text-gray-400" />
                      <p className="mt-2 text-xs font-semibold text-gray-800">
                        Wajib Foto Full-Body (Kepala–Kaki)
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                        Berdiri tegak penuh dari kepala hingga sepatu — latar otomatis disamakan ke studio krem &amp; lantai kayu ala Alya.
                      </p>
                    </div>
                  )}

                  {isBusyPhoto && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-950/65 p-4 text-center text-white backdrop-blur-[1px]">
                      <div className="h-8 w-8 animate-spin rounded-full border-3 border-white/30 border-t-[#BEF264]" />
                      <p className="mt-3 text-xs font-semibold text-[#BEF264]">
                        {isValidatingPhoto
                          ? 'Memindai Pose Full-Body...'
                          : isHarmonizingPoseAi
                            ? 'Menyamakan Pose AI (Alya)...'
                            : 'Menyamakan Studio Lokal (Alya)...'}
                      </p>
                      <p className="mt-1 text-[11px] text-white/85">
                        {isValidatingPhoto
                          ? 'Cek kepala, bahu, pinggul & kaki · Estimasi ±1–3 dtk'
                          : standardizeStage || 'Memproses segmen tubuh & backdrop studio...'}
                      </p>
                    </div>
                  )}
                </div>

                {avatarValidation && (
                  <div
                    className={`mt-2.5 rounded-xl border p-2.5 text-[11px] ${
                      avatarValidation.valid
                        ? 'border-lime-300 bg-[#BEF264]/30 text-gray-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    <div className="flex items-start gap-1.5 font-semibold">
                      {avatarValidation.valid ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                      )}
                      <span>{avatarValidation.summary}</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px]">
                      <span>{avatarValidation.detectedParts.head ? '✓ Kepala' : '✗ Kepala'}</span>
                      <span>{avatarValidation.detectedParts.torso ? '✓ Bahu' : '✗ Bahu'}</span>
                      <span>{avatarValidation.detectedParts.hips ? '✓ Pinggul' : '✗ Pinggul'}</span>
                      <span>{avatarValidation.detectedParts.ankles ? '✓ Kaki/Sepatu' : '✗ Kaki/Sepatu'}</span>
                    </div>
                  </div>
                )}

                {studioPhotoDataUrl && originalPhotoDataUrl && !isBusyPhoto && (
                  <div className="mt-2.5 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectVariant('studio')}
                        className={`min-h-[36px] rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          photoVariant === 'studio' || photoVariant === 'ai-pose'
                            ? 'bg-gray-900 text-white'
                            : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        {photoVariant === 'ai-pose' ? 'Studio Pose AI' : 'Studio (Alya)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectVariant('original')}
                        className={`min-h-[36px] rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          photoVariant === 'original'
                            ? 'bg-gray-900 text-white'
                            : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        Foto Asli
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleHarmonizePoseAi}
                      disabled={isBusyPhoto}
                      className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#7C3AED]/30 bg-[#7C3AED]/10 px-3 py-1.5 text-[11px] font-semibold text-[#5B21B6] transition-colors hover:bg-[#7C3AED]/15 disabled:opacity-50"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Samakan Pose AI (Alya)</span>
                    </button>

                    {poseHarmonizeNotice && (
                      <p className="rounded-xl border border-gray-200 bg-[#FAFAFA] px-2.5 py-2 text-[11px] leading-snug text-gray-600">
                        {poseHarmonizeNotice}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gray-900 px-3 py-2 text-xs font-semibold text-white">
                    <Camera className="h-3.5 w-3.5" />
                    <span>{avatarValidation && !avatarValidation.valid ? 'Foto Ulang' : 'Camera'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>

                  <label className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{avatarValidation && !avatarValidation.valid ? 'Upload Ulang' : 'Gallery'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-4 md:col-span-8">
                <div>
                  <label htmlFor="profile-name" className="block text-xs font-semibold text-gray-700">
                    Profile Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Me, Adek, Bestie..."
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="profile-undertone" className="block text-xs font-semibold text-gray-700">
                    Skin Tone / Undertone
                  </label>
                  <select
                    id="profile-undertone"
                    value={skinUndertone}
                    onChange={(e) => setSkinUndertone(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                  >
                    {SKIN_UNDERTONES.map((tone) => (
                      <option key={tone} value={tone}>
                        {tone}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-style" className="block text-xs font-semibold text-gray-700">
                    Style Preference
                  </label>
                  <input
                    id="profile-style"
                    type="text"
                    value={stylePreference}
                    onChange={(e) => setStylePreference(e.target.value)}
                    placeholder="e.g., Modest Gorpcore, Coquette, Blokecore"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="profile-notes" className="block text-xs font-semibold text-gray-700">
                    Notes (Optional)
                  </label>
                  <input
                    id="profile-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Petite height, prefers cropped outers"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                {formError && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {formError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="min-h-[44px] rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || isBusyPhoto || !photoDataUrl}
                    className="min-h-[44px] rounded-xl bg-[#BEF264] px-5 py-2 text-xs font-semibold text-[#111827] hover:bg-[#A3E635] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isSaving
                      ? 'Saving...'
                      : isBusyPhoto
                        ? 'Menyiapkan Studio...'
                        : 'Save Profile'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {cardNotice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-lime-300 bg-[#BEF264]/25 px-4 py-2.5 text-xs font-medium text-gray-900">
            <span>{cardNotice}</span>
            <button
              type="button"
              onClick={() => setCardNotice(null)}
              aria-label="Tutup catatan studio"
              className="rounded-lg p-1 text-gray-600 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {profiles.map((prof) => {
            const isCardBusy = standardizingProfileId === prof.id;
            return (
              <article
                key={prof.id}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-gray-200 bg-white p-4"
              >
                <div className="flex gap-4">
                  <img
                    src={prof.photoDataUrl}
                    alt={prof.name}
                    referrerPolicy="no-referrer"
                    className="h-32 w-24 shrink-0 rounded-2xl border border-gray-200 object-cover bg-[#EAE0CB]"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-bold text-gray-900">{prof.name}</h3>
                    <p className="mt-1 text-xs text-gray-600">{prof.skinUndertone}</p>
                    <p className="mt-1 text-xs font-medium text-gray-500">{prof.stylePreference}</p>
                    {prof.notes && (
                      <p className="mt-2 line-clamp-2 text-xs text-gray-400">{prof.notes}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-1.5 border-t border-gray-100 pt-3">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectForTryOn(prof.id)}
                      className="inline-flex min-h-[40px] min-w-0 items-center gap-1.5 rounded-xl bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#BEF264]" />
                      <span className="truncate">Try Fits On {prof.name}</span>
                    </button>

                    {!prof.isDemo && (
                      <button
                        type="button"
                        onClick={() => handleStandardizeSavedProfile(prof)}
                        disabled={Boolean(standardizingProfileId)}
                        className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-[#7C3AED]" />
                        <span>{isCardBusy ? 'Menyamakan...' : 'Samakan Studio'}</span>
                      </button>
                    )}
                  </div>

                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(prof.id)}
                      aria-label={`Delete profile ${prof.name}`}
                      className="flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:border-red-200 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Saved Lookbook Gallery */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-gray-900">Saved Lookbook</h2>
            <p className="text-xs text-gray-500">
              Your favorite Virtual Try-On combinations persisted in IndexedDB.
            </p>
          </div>
          <span className="font-mono text-xs text-gray-500 tabular-nums">
            {lookbook.length} saved
          </span>
        </div>

        {lookbook.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lookbook.map((entry) => (
              <article
                key={entry.id}
                className="flex flex-col justify-between rounded-3xl border border-gray-200 bg-white p-4"
              >
                <div>
                  {entry.generatedImageUrl ? (
                    <img
                      src={entry.generatedImageUrl}
                      alt={`Lookbook fit for ${entry.profileName}`}
                      referrerPolicy="no-referrer"
                      className="aspect-[3/4] w-full rounded-2xl object-cover bg-[#FAFAFA]"
                    />
                  ) : (
                    <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#FAFAFA] p-3">
                      {entry.fallbackPreviewItems.slice(0, 6).map((item) => (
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
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 text-xs text-gray-500">
                    <span className="font-semibold text-gray-900">{entry.profileName}</span>
                    <span className="font-mono font-bold text-gray-900 tabular-nums">
                      {entry.matchScore}% Match
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-gray-700">
                    {entry.selectedSummary.join(' · ')}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-gray-600">
                    {entry.stylistAdvice}
                  </p>
                </div>

                <div className="mt-4 flex justify-end border-t border-gray-100 pt-3">
                  <button
                    type="button"
                    onClick={() => onDeleteLookbook(entry.id)}
                    aria-label={`Remove lookbook entry for ${entry.profileName}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold text-gray-500 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-gray-900">No saved looks yet</p>
            <p className="mt-1 text-xs text-gray-500">
              Generate a Virtual Try-On in the Try-On studio and tap Save to Lookbook.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
