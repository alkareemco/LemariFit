import { DEMO_PROFILE, DEMO_WARDROBE_ITEMS } from '../data/seedData';
import type { BodyProfile, LookbookEntry, WardrobeItem } from '../types/wardrobe';

const DB_NAME = 'LemariFitDB';
const DB_VERSION = 1;

const STORE_WARDROBE = 'wardrobe';
const STORE_PROFILES = 'profiles';
const STORE_LOOKBOOK = 'lookbook';
const STORE_META = 'meta';

interface MetaRecord {
  key: string;
  value: unknown;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_WARDROBE)) {
        db.createObjectStore(STORE_WARDROBE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LOOKBOOK)) {
        db.createObjectStore(STORE_LOOKBOOK, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
  });
}

async function putInStore<T>(storeName: string, record: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed writing to ${storeName}`));
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed deleting from ${storeName}`));
  });
}

async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => {
      const rec = req.result as MetaRecord | undefined;
      resolve(rec ? (rec.value as T) : undefined);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed reading meta'));
  });
}

async function setMeta(key: string, value: unknown): Promise<void> {
  await putInStore<MetaRecord>(STORE_META, { key, value });
}

export async function initializeWardrobeDb(): Promise<{
  items: WardrobeItem[];
  profiles: BodyProfile[];
  lookbook: LookbookEntry[];
  hasDemoData: boolean;
}> {
  const alreadySeeded = await getMeta<boolean>('seeded');
  if (!alreadySeeded) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_WARDROBE, STORE_PROFILES, STORE_META], 'readwrite');
      const wardrobeStore = tx.objectStore(STORE_WARDROBE);
      for (const item of DEMO_WARDROBE_ITEMS) {
        wardrobeStore.put(item);
      }
      tx.objectStore(STORE_PROFILES).put(DEMO_PROFILE);
      tx.objectStore(STORE_META).put({ key: 'seeded', value: true });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed seeding demo wardrobe'));
    });
  }

  const [items, profiles, lookbook] = await Promise.all([
    getAllFromStore<WardrobeItem>(STORE_WARDROBE),
    getAllFromStore<BodyProfile>(STORE_PROFILES),
    getAllFromStore<LookbookEntry>(STORE_LOOKBOOK),
  ]);

  items.sort((a, b) => b.createdAt - a.createdAt);
  profiles.sort((a, b) => b.createdAt - a.createdAt);
  lookbook.sort((a, b) => b.createdAt - a.createdAt);

  const hasDemoData =
    items.some((i) => i.isDemo) || profiles.some((p) => p.isDemo);

  return { items, profiles, lookbook, hasDemoData };
}

export async function saveWardrobeItem(item: WardrobeItem): Promise<void> {
  await putInStore(STORE_WARDROBE, item);
}

export async function removeWardrobeItem(id: string): Promise<void> {
  await deleteFromStore(STORE_WARDROBE, id);
}

export async function saveBodyProfile(profile: BodyProfile): Promise<void> {
  await putInStore(STORE_PROFILES, profile);
}

export async function removeBodyProfile(id: string): Promise<void> {
  await deleteFromStore(STORE_PROFILES, id);
}

export async function saveLookbookEntry(entry: LookbookEntry): Promise<void> {
  await putInStore(STORE_LOOKBOOK, entry);
}

export async function removeLookbookEntry(id: string): Promise<void> {
  await deleteFromStore(STORE_LOOKBOOK, id);
}

export async function clearDemoData(): Promise<{
  items: WardrobeItem[];
  profiles: BodyProfile[];
}> {
  const [items, profiles] = await Promise.all([
    getAllFromStore<WardrobeItem>(STORE_WARDROBE),
    getAllFromStore<BodyProfile>(STORE_PROFILES),
  ]);

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_WARDROBE, STORE_PROFILES, STORE_META], 'readwrite');
    const wStore = tx.objectStore(STORE_WARDROBE);
    const pStore = tx.objectStore(STORE_PROFILES);

    for (const item of items) {
      if (item.isDemo) wStore.delete(item.id);
    }
    for (const prof of profiles) {
      if (prof.isDemo) pStore.delete(prof.id);
    }
    tx.objectStore(STORE_META).put({ key: 'demoCleared', value: true });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed clearing demo data'));
  });

  return {
    items: items.filter((i) => !i.isDemo).sort((a, b) => b.createdAt - a.createdAt),
    profiles: profiles.filter((p) => !p.isDemo).sort((a, b) => b.createdAt - a.createdAt),
  };
}

export async function restoreDemoData(): Promise<{
  items: WardrobeItem[];
  profiles: BodyProfile[];
}> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_WARDROBE, STORE_PROFILES, STORE_META], 'readwrite');
    const wStore = tx.objectStore(STORE_WARDROBE);
    for (const item of DEMO_WARDROBE_ITEMS) {
      wStore.put(item);
    }
    tx.objectStore(STORE_PROFILES).put(DEMO_PROFILE);
    tx.objectStore(STORE_META).put({ key: 'demoCleared', value: false });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed restoring demo data'));
  });

  const [items, profiles] = await Promise.all([
    getAllFromStore<WardrobeItem>(STORE_WARDROBE),
    getAllFromStore<BodyProfile>(STORE_PROFILES),
  ]);

  return {
    items: items.sort((a, b) => b.createdAt - a.createdAt),
    profiles: profiles.sort((a, b) => b.createdAt - a.createdAt),
  };
}
