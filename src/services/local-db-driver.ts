import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings, DatabaseHealth, Order, Product, User } from '@/types/models';
import { DbMode, LocalCacheSnapshot, LocalDbDriver, SyncQueueItem } from './local-db-types';

const KEYS_BY_MODE = {
  live: {
    meta: 'orderflow_cache_meta_v2',
    orders: 'orderflow_cache_orders_v2',
    drafts: 'orderflow_cache_drafts_v2',
    products: 'orderflow_cache_products_v2',
    users: 'orderflow_cache_users_v2',
    queue: 'orderflow_cache_queue_v2',
  },
  test: {
    meta: 'orderflow_test_meta_v1',
    orders: 'orderflow_test_orders_v1',
    drafts: 'orderflow_test_drafts_v1',
    products: 'orderflow_test_products_v1',
    users: 'orderflow_test_users_v1',
    queue: 'orderflow_test_queue_v1',
  },
} as const;

let currentMode: DbMode = 'live';

function getKeys() {
  return KEYS_BY_MODE[currentMode];
}

interface StoredMeta {
  user: User | null;
  settings: AppSettings | null;
  health: DatabaseHealth | null;
  lastSyncedAt: string | null;
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function readList<T>(key: string): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  return safeParse<T[]>(raw, []);
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

/**
 * Web fallback local cache driver backed by AsyncStorage (localStorage on web).
 * Native iOS & Android automatically resolve `local-db-driver.native.ts` (expo-sqlite).
 */
export const localDbDriver: LocalDbDriver = {
  setMode(mode: DbMode): void {
    currentMode = mode;
  },

  getMode(): DbMode {
    return currentMode;
  },

  getDbName(): string {
    return currentMode === 'test' ? 'orderflow_test_v1.db (web)' : 'orderflow_cache_v1.db (web)';
  },

  async hydrateSnapshot(): Promise<LocalCacheSnapshot> {
    const KEYS = getKeys();
    const entries = await AsyncStorage.multiGet([
      KEYS.meta,
      KEYS.orders,
      KEYS.drafts,
      KEYS.products,
      KEYS.users,
      KEYS.queue,
    ]);
    const map = new Map(entries);
    const meta = safeParse<StoredMeta>(map.get(KEYS.meta) ?? null, {
      user: null,
      settings: null,
      health: null,
      lastSyncedAt: null,
    });
    const orders = safeParse<Order[]>(map.get(KEYS.orders) ?? null, []);
    const drafts = safeParse<Order[]>(map.get(KEYS.drafts) ?? null, []);
    const products = safeParse<Product[]>(map.get(KEYS.products) ?? null, []);
    const users = safeParse<User[]>(map.get(KEYS.users) ?? null, []);
    const queue = safeParse<SyncQueueItem[]>(map.get(KEYS.queue) ?? null, []);

    return {
      user: meta.user,
      settings: meta.settings,
      health: meta.health,
      orders,
      drafts,
      products,
      users,
      lastSyncedAt: meta.lastSyncedAt,
      pendingSyncCount: queue.length,
    };
  },

  async saveSessionMeta(patch): Promise<void> {
    const KEYS = getKeys();
    const raw = await AsyncStorage.getItem(KEYS.meta);
    const current = safeParse<StoredMeta>(raw, {
      user: null,
      settings: null,
      health: null,
      lastSyncedAt: null,
    });
    const next: StoredMeta = {
      user: patch.user !== undefined ? patch.user : current.user,
      settings: patch.settings !== undefined ? patch.settings : current.settings,
      health: patch.health !== undefined ? patch.health : current.health,
      lastSyncedAt:
        patch.lastSyncedAt !== undefined ? patch.lastSyncedAt : current.lastSyncedAt,
    };
    await writeJson(KEYS.meta, next);
  },

  async replaceOrders(orders: Order[]): Promise<void> {
    const KEYS = getKeys();
    await writeJson(KEYS.orders, orders);
  },

  async upsertOrders(incoming: Order[]): Promise<void> {
    if (incoming.length === 0) return;
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.orders);
    const byId = new Map(current.map((o) => [o._id, o]));
    for (const o of incoming) {
      byId.set(o._id, o);
    }
    const merged = Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    await writeJson(KEYS.orders, merged);
  },

  async deleteOrder(id: string): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.orders);
    await writeJson(
      KEYS.orders,
      current.filter((o) => o._id !== id)
    );
  },

  async getOrderById(id: string): Promise<Order | null> {
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.orders);
    return current.find((o) => o._id === id) || null;
  },

  async upsertDrafts(incoming: Order[]): Promise<void> {
    if (incoming.length === 0) return;
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.drafts);
    const byId = new Map(current.map((d) => [d._id, d]));
    for (const d of incoming) {
      byId.set(d._id, d);
    }
    const merged = Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    await writeJson(KEYS.drafts, merged);
  },

  async deleteDraft(id: string): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.drafts);
    await writeJson(
      KEYS.drafts,
      current.filter((d) => d._id !== id)
    );
  },

  async getDraftById(id: string): Promise<Order | null> {
    const KEYS = getKeys();
    const current = await readList<Order>(KEYS.drafts);
    return current.find((d) => d._id === id) || null;
  },

  async clearDrafts(): Promise<void> {
    const KEYS = getKeys();
    await AsyncStorage.removeItem(KEYS.drafts);
  },

  async replaceProducts(products: Product[]): Promise<void> {
    const KEYS = getKeys();
    await writeJson(KEYS.products, products);
  },

  async upsertProduct(product: Product): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<Product>(KEYS.products);
    const filtered = current.filter((p) => p._id !== product._id);
    const merged = [product, ...filtered].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    await writeJson(KEYS.products, merged);
  },

  async deleteProduct(id: string): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<Product>(KEYS.products);
    await writeJson(
      KEYS.products,
      current.filter((p) => p._id !== id)
    );
  },

  async replaceUsers(users: User[]): Promise<void> {
    const KEYS = getKeys();
    await writeJson(KEYS.users, users);
  },

  async upsertUser(user: User): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<User>(KEYS.users);
    const filtered = current.filter((u) => u._id !== user._id);
    const merged = [user, ...filtered].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    await writeJson(KEYS.users, merged);
  },

  async deleteUser(id: string): Promise<void> {
    const KEYS = getKeys();
    const current = await readList<User>(KEYS.users);
    await writeJson(
      KEYS.users,
      current.filter((u) => u._id !== id)
    );
  },

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    const KEYS = getKeys();
    return readList<SyncQueueItem>(KEYS.queue);
  },

  async enqueueSync(item: SyncQueueItem): Promise<void> {
    const KEYS = getKeys();
    const queue = await readList<SyncQueueItem>(KEYS.queue);
    queue.push(item);
    await writeJson(KEYS.queue, queue);
  },

  async removeSyncItem(id: string): Promise<void> {
    const KEYS = getKeys();
    const queue = await readList<SyncQueueItem>(KEYS.queue);
    await writeJson(
      KEYS.queue,
      queue.filter((q) => q.id !== id)
    );
  },

  async updateSyncItemError(id: string, retries: number, lastError: string): Promise<void> {
    const KEYS = getKeys();
    const queue = await readList<SyncQueueItem>(KEYS.queue);
    const next = queue.map((q) => (q.id === id ? { ...q, retries, lastError } : q));
    await writeJson(KEYS.queue, next);
  },

  async clearAll(): Promise<void> {
    const KEYS = getKeys();
    await AsyncStorage.multiRemove([
      KEYS.meta,
      KEYS.orders,
      KEYS.drafts,
      KEYS.products,
      KEYS.users,
      KEYS.queue,
    ]);
  },
};
