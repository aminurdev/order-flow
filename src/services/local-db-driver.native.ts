import * as SQLite from 'expo-sqlite';
import { AppSettings, DatabaseHealth, Order, Product, User } from '@/types/models';
import { DbMode, LocalCacheSnapshot, LocalDbDriver, SyncQueueItem } from './local-db-types';

const DB_NAMES: Record<DbMode, string> = {
  live: 'orderflow_cache_v1.db',
  test: 'orderflow_test_v1.db',
};

let currentMode: DbMode = 'live';
const dbInstances: Record<DbMode, SQLite.SQLiteDatabase | null> = {
  live: null,
  test: null,
};

function getDb(mode: DbMode = currentMode): SQLite.SQLiteDatabase {
  const existing = dbInstances[mode];
  if (existing) return existing;
  const db = SQLite.openDatabaseSync(DB_NAMES[mode]);
  db.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_drafts_created_at ON drafts(created_at DESC);

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_products_created_at ON products(created_at DESC);

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC);

    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY NOT NULL,
      action TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      retries INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
  `);
  dbInstances[mode] = db;
  return db;
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function setMetaKey(db: SQLite.SQLiteDatabase, key: string, value: unknown): void {
  if (value === null || value === undefined) {
    db.runSync('DELETE FROM meta WHERE key = ?', [key]);
  } else {
    db.runSync(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)]
    );
  }
}

/**
 * Native SQLite cache database driver powered by `expo-sqlite` (JSI synchronous C++ bridge).
 * Reads entire cached workspace in < 5ms on cold start.
 */
export const localDbDriver: LocalDbDriver = {
  setMode(mode: DbMode): void {
    currentMode = mode;
  },

  getMode(): DbMode {
    return currentMode;
  },

  getDbName(): string {
    return DB_NAMES[currentMode];
  },

  async hydrateSnapshot(): Promise<LocalCacheSnapshot> {
    const db = getDb();

    const metaRows = db.getAllSync<{ key: string; value: string }>(
      'SELECT key, value FROM meta'
    );
    const metaMap = new Map(metaRows.map((r) => [r.key, r.value]));

    const orderRows = db.getAllSync<{ data: string }>(
      'SELECT data FROM orders ORDER BY created_at DESC'
    );
    const draftRows = db.getAllSync<{ data: string }>(
      'SELECT data FROM drafts ORDER BY created_at DESC'
    );
    const productRows = db.getAllSync<{ data: string }>(
      'SELECT data FROM products ORDER BY created_at DESC'
    );
    const userRows = db.getAllSync<{ data: string }>(
      'SELECT data FROM users ORDER BY created_at DESC'
    );
    const queueCountRow = db.getFirstSync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM sync_queue'
    );

    return {
      user: safeParse<User | null>(metaMap.get('user'), null),
      settings: safeParse<AppSettings | null>(metaMap.get('settings'), null),
      health: safeParse<DatabaseHealth | null>(metaMap.get('health'), null),
      lastSyncedAt: safeParse<string | null>(metaMap.get('lastSyncedAt'), null),
      orders: orderRows
        .map((r) => safeParse<Order | null>(r.data, null))
        .filter((o): o is Order => o !== null),
      drafts: draftRows
        .map((r) => safeParse<Order | null>(r.data, null))
        .filter((d): d is Order => d !== null),
      products: productRows
        .map((r) => safeParse<Product | null>(r.data, null))
        .filter((p): p is Product => p !== null),
      users: userRows
        .map((r) => safeParse<User | null>(r.data, null))
        .filter((u): u is User => u !== null),
      pendingSyncCount: queueCountRow?.cnt ?? 0,
    };
  },

  async saveSessionMeta(meta): Promise<void> {
    const db = getDb();
    db.withTransactionSync(() => {
      if (meta.user !== undefined) setMetaKey(db, 'user', meta.user);
      if (meta.settings !== undefined) setMetaKey(db, 'settings', meta.settings);
      if (meta.health !== undefined) setMetaKey(db, 'health', meta.health);
      if (meta.lastSyncedAt !== undefined) setMetaKey(db, 'lastSyncedAt', meta.lastSyncedAt);
    });
  },

  async replaceOrders(orders: Order[]): Promise<void> {
    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('DELETE FROM orders');
      const stmt = db.prepareSync(
        'INSERT INTO orders (id, status, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)'
      );
      try {
        for (const o of orders) {
          stmt.executeSync([
            o._id,
            o.status,
            o.createdAt,
            o.updatedAt || o.createdAt,
            JSON.stringify(o),
          ]);
        }
      } finally {
        stmt.finalizeSync();
      }
    });
  },

  async upsertOrders(orders: Order[]): Promise<void> {
    if (orders.length === 0) return;
    const db = getDb();
    db.withTransactionSync(() => {
      const stmt = db.prepareSync(
        `INSERT INTO orders (id, status, created_at, updated_at, data)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           data = excluded.data`
      );
      try {
        for (const o of orders) {
          stmt.executeSync([
            o._id,
            o.status,
            o.createdAt,
            o.updatedAt || o.createdAt,
            JSON.stringify(o),
          ]);
        }
      } finally {
        stmt.finalizeSync();
      }
    });
  },

  async deleteOrder(id: string): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM orders WHERE id = ?', [id]);
  },

  async getOrderById(id: string): Promise<Order | null> {
    const db = getDb();
    const row = db.getFirstSync<{ data: string }>('SELECT data FROM orders WHERE id = ?', [id]);
    return safeParse<Order | null>(row?.data, null);
  },

  async upsertDrafts(drafts: Order[]): Promise<void> {
    if (drafts.length === 0) return;
    const db = getDb();
    db.withTransactionSync(() => {
      const stmt = db.prepareSync(
        `INSERT INTO drafts (id, created_at, updated_at, data)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           data = excluded.data`
      );
      try {
        for (const d of drafts) {
          stmt.executeSync([
            d._id,
            d.createdAt,
            d.updatedAt || d.createdAt,
            JSON.stringify(d),
          ]);
        }
      } finally {
        stmt.finalizeSync();
      }
    });
  },

  async deleteDraft(id: string): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM drafts WHERE id = ?', [id]);
  },

  async getDraftById(id: string): Promise<Order | null> {
    const db = getDb();
    const row = db.getFirstSync<{ data: string }>('SELECT data FROM drafts WHERE id = ?', [id]);
    return safeParse<Order | null>(row?.data, null);
  },

  async clearDrafts(): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM drafts');
  },

  async replaceProducts(products: Product[]): Promise<void> {
    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('DELETE FROM products');
      const stmt = db.prepareSync(
        'INSERT INTO products (id, created_at, data) VALUES (?, ?, ?)'
      );
      try {
        for (const p of products) {
          stmt.executeSync([p._id, p.createdAt, JSON.stringify(p)]);
        }
      } finally {
        stmt.finalizeSync();
      }
    });
  },

  async upsertProduct(product: Product): Promise<void> {
    const db = getDb();
    db.runSync(
      `INSERT INTO products (id, created_at, data)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         created_at = excluded.created_at,
         data = excluded.data`,
      [product._id, product.createdAt, JSON.stringify(product)]
    );
  },

  async deleteProduct(id: string): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM products WHERE id = ?', [id]);
  },

  async replaceUsers(users: User[]): Promise<void> {
    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('DELETE FROM users');
      const stmt = db.prepareSync(
        'INSERT INTO users (id, created_at, data) VALUES (?, ?, ?)'
      );
      try {
        for (const u of users) {
          stmt.executeSync([u._id, u.createdAt, JSON.stringify(u)]);
        }
      } finally {
        stmt.finalizeSync();
      }
    });
  },

  async upsertUser(user: User): Promise<void> {
    const db = getDb();
    db.runSync(
      `INSERT INTO users (id, created_at, data)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         created_at = excluded.created_at,
         data = excluded.data`,
      [user._id, user.createdAt, JSON.stringify(user)]
    );
  },

  async deleteUser(id: string): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM users WHERE id = ?', [id]);
  },

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    const db = getDb();
    const rows = db.getAllSync<{
      id: string;
      action: string;
      payload: string;
      created_at: string;
      retries: number;
      last_error: string | null;
    }>('SELECT id, action, payload, created_at, retries, last_error FROM sync_queue ORDER BY created_at ASC');

    return rows.map((r) => ({
      id: r.id,
      action: r.action as SyncQueueItem['action'],
      payload: safeParse(r.payload, {}),
      createdAt: r.created_at,
      retries: r.retries,
      lastError: r.last_error,
    }));
  },

  async enqueueSync(item: SyncQueueItem): Promise<void> {
    const db = getDb();
    db.runSync(
      'INSERT INTO sync_queue (id, action, payload, created_at, retries, last_error) VALUES (?, ?, ?, ?, ?, ?)',
      [
        item.id,
        item.action,
        JSON.stringify(item.payload),
        item.createdAt,
        item.retries,
        item.lastError ?? null,
      ]
    );
  },

  async removeSyncItem(id: string): Promise<void> {
    const db = getDb();
    db.runSync('DELETE FROM sync_queue WHERE id = ?', [id]);
  },

  async updateSyncItemError(id: string, retries: number, lastError: string): Promise<void> {
    const db = getDb();
    db.runSync('UPDATE sync_queue SET retries = ?, last_error = ? WHERE id = ?', [
      retries,
      lastError,
      id,
    ]);
  },

  async clearAll(): Promise<void> {
    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('DELETE FROM meta');
      db.runSync('DELETE FROM orders');
      db.runSync('DELETE FROM drafts');
      db.runSync('DELETE FROM products');
      db.runSync('DELETE FROM users');
      db.runSync('DELETE FROM sync_queue');
    });
  },
};
