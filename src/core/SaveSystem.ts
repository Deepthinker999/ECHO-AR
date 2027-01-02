/** IndexedDB save slot. One slot is enough for a single-player game. */

export interface SaveData {
  version: 1;
  savedAt: number;
  player: { biome: string; x: number; y: number; z: number; yaw: number; hp: number; stamina: number };
  time: { time: number; day: number };
  inventory: { slots: (Stack | null)[]; quick: (Stack | null)[]; quickIndex: number };
  book: CapturedSave[];
  discovered: string[];
  companionUid: string | null;
  counters: Record<string, number>;
  claimed: string[];
  visited: string[];
  scriptures: string[];
  echoes: number;
  level: number;
  xp: number;
}

export interface Stack {
  item: string;
  qty: number;
}

export interface CapturedSave {
  uid: string;
  speciesId: string;
  level: number;
  coin: string;
  hp: number;
  maxHp: number;
  shaded: boolean;
  nickname?: string;
}

const DB_NAME = 'echo-ar';
const STORE = 'saves';
const KEY = 'slot-1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the save database.'));
  });
}

export class SaveSystem {
  private available = true;

  async load(): Promise<SaveData | null> {
    if (!this.available) return null;
    try {
      const db = await openDb();
      const raw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(KEY);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (!raw || typeof raw !== 'object') return null;
      const data = raw as SaveData;
      if (data.version !== 1 || !data.player || !data.inventory || !Array.isArray(data.book)) return null;
      return data;
    } catch {
      this.available = false;
      return null;
    }
  }

  async save(data: SaveData): Promise<boolean> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(data, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return true;
    } catch {
      return false;
    }
  }

  async clear(): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // Nothing to clear.
    }
  }
}
