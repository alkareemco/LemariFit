import { useEffect, useMemo, useState } from 'react';
import { Camera, Home, Layers, Server, Sparkles, Users } from 'lucide-react';
import { EditItemModal } from './components/EditItemModal';
import { HomeOotdView } from './components/HomeOotdView';
import { LocalAiSettingsModal } from './components/LocalAiSettingsModal';
import { LockersView } from './components/LockersView';
import { ProfilesLookbookView } from './components/ProfilesLookbookView';
import { ScanItemModal } from './components/ScanItemModal';
import { TryOnStudioView } from './components/TryOnStudioView';
import {
  clearDemoData,
  initializeWardrobeDb,
  removeBodyProfile,
  removeLookbookEntry,
  removeWardrobeItem,
  restoreDemoData,
  saveBodyProfile,
  saveLookbookEntry,
  saveWardrobeItem,
} from './db/indexedDb';
import type { BodyProfile, LookbookEntry, TryOnSelection, WardrobeItem } from './types/wardrobe';
import { generateDailyOotd, getTodayDateKey } from './utils/ootdEngine';

type AppTab = 'today' | 'lockers' | 'tryon' | 'profiles';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
  { id: 'today', label: 'Today', icon: Home },
  { id: 'lockers', label: 'Lockers', icon: Layers },
  { id: 'tryon', label: 'Try-On', icon: Sparkles },
  { id: 'profiles', label: 'Profiles', icon: Users },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [isLoading, setIsLoading] = useState(true);
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [profiles, setProfiles] = useState<BodyProfile[]>([]);
  const [lookbook, setLookbook] = useState<LookbookEntry[]>([]);
  const [shuffleIndex, setShuffleIndex] = useState(0);

  const [scanOpen, setScanOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);

  const [tryOnSelection, setTryOnSelection] = useState<TryOnSelection>({
    profileId: null,
    topId: null,
    outerwearId: null,
    bottomId: null,
    headwearId: null,
    footwearId: null,
    accessoryIds: [],
  });

  useEffect(() => {
    let mounted = true;
    initializeWardrobeDb()
      .then((data) => {
        if (!mounted) return;
        setItems(data.items);
        setProfiles(data.profiles);
        setLookbook(data.lookbook);

        const initialOotd = generateDailyOotd(data.items, getTodayDateKey(), 0);
        setTryOnSelection({
          profileId: data.profiles[0]?.id ?? null,
          topId: initialOotd.top?.id ?? null,
          outerwearId: initialOotd.outerwear?.id ?? null,
          bottomId: initialOotd.bottom?.id ?? null,
          headwearId: initialOotd.headwear?.id ?? null,
          footwearId: initialOotd.footwear?.id ?? null,
          accessoryIds: initialOotd.accessory ? [initialOotd.accessory.id] : [],
        });
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const ootd = useMemo(
    () => generateDailyOotd(items, getTodayDateKey(), shuffleIndex),
    [items, shuffleIndex],
  );

  const hasDemoData = useMemo(
    () => items.some((i) => i.isDemo) || profiles.some((p) => p.isDemo),
    [items, profiles],
  );

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === tryOnSelection.profileId) ?? profiles[0] ?? null,
    [profiles, tryOnSelection.profileId],
  );

  const handleSaveNewItem = async (item: WardrobeItem) => {
    await saveWardrobeItem(item);
    setItems((prev) => [item, ...prev.filter((i) => i.id !== item.id)]);
    setActiveTab('lockers');
  };

  const handleUpdateItem = async (updated: WardrobeItem) => {
    await saveWardrobeItem(updated);
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
  };

  const handleDeleteItem = async (id: string) => {
    await removeWardrobeItem(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleSaveProfile = async (profile: BodyProfile) => {
    await saveBodyProfile(profile);
    setProfiles((prev) => [profile, ...prev.filter((p) => p.id !== profile.id)]);
    setTryOnSelection((prev) => ({ ...prev, profileId: profile.id }));
  };

  const handleDeleteProfile = async (id: string) => {
    await removeBodyProfile(id);
    setProfiles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      setTryOnSelection((sel) => ({
        ...sel,
        profileId: sel.profileId === id ? (next[0]?.id ?? null) : sel.profileId,
      }));
      return next;
    });
  };

  const handleSaveLookbook = async (entry: LookbookEntry) => {
    await saveLookbookEntry(entry);
    setLookbook((prev) => [entry, ...prev]);
  };

  const handleDeleteLookbook = async (id: string) => {
    await removeLookbookEntry(id);
    setLookbook((prev) => prev.filter((l) => l.id !== id));
  };

  const handleClearDemo = async () => {
    const res = await clearDemoData();
    setItems(res.items);
    setProfiles(res.profiles);
    setTryOnSelection({
      profileId: res.profiles[0]?.id ?? null,
      topId: null,
      outerwearId: null,
      bottomId: null,
      headwearId: null,
      footwearId: null,
      accessoryIds: [],
    });
  };

  const handleRestoreDemo = async () => {
    const res = await restoreDemoData();
    setItems(res.items);
    setProfiles(res.profiles);
    const nextOotd = generateDailyOotd(res.items, getTodayDateKey(), 0);
    setTryOnSelection({
      profileId: res.profiles[0]?.id ?? null,
      topId: nextOotd.top?.id ?? null,
      outerwearId: nextOotd.outerwear?.id ?? null,
      bottomId: nextOotd.bottom?.id ?? null,
      headwearId: nextOotd.headwear?.id ?? null,
      footwearId: nextOotd.footwear?.id ?? null,
      accessoryIds: nextOotd.accessory ? [nextOotd.accessory.id] : [],
    });
  };

  const handleTryOotd = () => {
    setTryOnSelection({
      profileId: activeProfile?.id ?? profiles[0]?.id ?? null,
      topId: ootd.top?.id ?? null,
      outerwearId: ootd.outerwear?.id ?? null,
      bottomId: ootd.bottom?.id ?? null,
      headwearId: ootd.headwear?.id ?? null,
      footwearId: ootd.footwear?.id ?? null,
      accessoryIds: ootd.accessory ? [ootd.accessory.id] : [],
    });
    setActiveTab('tryon');
  };

  const handleSelectProfileForTryOn = (profileId: string) => {
    setTryOnSelection((prev) => ({ ...prev, profileId }));
    setActiveTab('tryon');
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827]">
      {/* Desktop & Mobile Top Navigation Header (3-Zone Contract on Desktop) */}
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:h-16 sm:px-6">
          {/* Zone 1: Single Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className="font-display text-lg font-bold tracking-tight text-gray-900 whitespace-nowrap shrink-0"
          >
            LemariFit
          </button>

          {/* Zone 2: Clean Single-Line Nav Links (Desktop) */}
          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`min-h-[40px] border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-gray-900 text-gray-900'
                      : 'border-transparent text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Settings + Scan */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Server AI Lokal"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-transform hover:bg-gray-50 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Server className="h-3.5 w-3.5 text-[#3F6212]" />
              <span className="hidden sm:inline">AI Lokal</span>
            </button>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gray-900 px-3.5 py-2 text-xs font-semibold text-white transition-transform hover:bg-gray-800 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Camera className="h-3.5 w-3.5 text-[#BEF264]" />
              <span>Scan Item</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-12 md:pt-7">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-96 animate-pulse rounded-3xl border border-gray-200 bg-white lg:col-span-8" />
            <div className="h-96 animate-pulse rounded-3xl border border-gray-200 bg-white lg:col-span-4" />
          </div>
        ) : (
          <>
            {activeTab === 'today' && (
              <HomeOotdView
                ootd={ootd}
                itemsCount={items.length}
                profilesCount={profiles.length}
                lookbookCount={lookbook.length}
                recentLookbook={lookbook}
                activeProfile={activeProfile}
                hasDemoData={hasDemoData}
                onShuffleOotd={() => setShuffleIndex((prev) => prev + 1)}
                onTryOotd={handleTryOotd}
                onOpenScan={() => setScanOpen(true)}
                onOpenLockers={() => setActiveTab('lockers')}
                onOpenProfiles={() => setActiveTab('profiles')}
                onClearDemoData={handleClearDemo}
                onRestoreDemoData={handleRestoreDemo}
              />
            )}

            {activeTab === 'lockers' && (
              <LockersView
                items={items}
                onOpenScan={() => setScanOpen(true)}
                onEditItem={(item) => setEditingItem(item)}
              />
            )}

            {activeTab === 'tryon' && (
              <TryOnStudioView
                items={items}
                profiles={profiles}
                selection={tryOnSelection}
                onChangeSelection={setTryOnSelection}
                onSaveLookbook={handleSaveLookbook}
                onOpenProfiles={() => setActiveTab('profiles')}
              />
            )}

            {activeTab === 'profiles' && (
              <ProfilesLookbookView
                profiles={profiles}
                lookbook={lookbook}
                onSaveProfile={handleSaveProfile}
                onDeleteProfile={handleDeleteProfile}
                onDeleteLookbook={handleDeleteLookbook}
                onSelectForTryOn={handleSelectProfileForTryOn}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {NAV_ITEMS.map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-gray-900' : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {nav.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <ScanItemModal
        isOpen={scanOpen}
        onClose={() => setScanOpen(false)}
        onSaveItem={handleSaveNewItem}
      />

      <LocalAiSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {editingItem && (
        <EditItemModal
          key={editingItem.id}
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={handleUpdateItem}
          onDelete={handleDeleteItem}
        />
      )}
    </div>
  );
}
