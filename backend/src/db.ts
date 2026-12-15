import { Db, MongoClient, ObjectId } from 'mongodb';
import { hashPasswordAsync } from './auth';
import type { AppSettings, DatabaseHealth, Order, Product, StoredUser, User } from './types';

function getDbName(): string {
  return process.env.MONGODB_DB_NAME?.trim() || 'order_automation';
}

export function getDefaultSettings(): AppSettings {
  return {
    _id: 'global',
    defaultOrderInputMode: 'textarea',
    productInputMode: 'both',
    lineByLineOrder: [
      'recipient_name',
      'recipient_phone',
      'recipient_address',
      'cod_amount',
      'product_or_note',
    ],
    requiredOrderFields: ['recipient_name', 'recipient_phone', 'recipient_address'],
    autoCalculateCodFromProducts: true,
    defaultDeliveryCharge: 0,
    defaultOrderWeight: 0.5,
    invoicePrefix: 'ORD',
    steadfastBaseUrl:
      process.env.STEADFAST_BASE_URL?.trim() || 'https://portal.packzy.com/api/v1',
    steadfastApiKey: process.env.STEADFAST_API_KEY?.trim() || '',
    steadfastSecretKey: process.env.STEADFAST_SECRET_KEY?.trim() || '',
    hasSteadfastCredentials: Boolean(
      process.env.STEADFAST_API_KEY?.trim() && process.env.STEADFAST_SECRET_KEY?.trim()
    ),
    updatedAt: new Date().toISOString(),
  };
}

// Reused across warm serverless invocations (Vercel / AWS Lambda / Node)
const globalCache = globalThis as unknown as {
  _orderflowMongoClient?: MongoClient;
  _orderflowMongoDb?: Db;
  _orderflowMongoInitPromise?: Promise<Db>;
  _orderflowBootstrapped?: boolean;
  _orderflowSettingsCache?: { data: AppSettings; fetchedAt: number };
};

const SETTINGS_CACHE_TTL_MS = 15_000;

async function buildEnvAdmin(): Promise<StoredUser | null> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!email || !password) return null;

  const name = process.env.ADMIN_NAME?.trim() || 'Admin';
  const phone = process.env.ADMIN_PHONE?.trim() || '';
  return {
    _id: new ObjectId().toHexString(),
    name,
    email,
    phone,
    role: 'admin',
    active: true,
    passwordHash: await hashPasswordAsync(password),
    createdAt: new Date().toISOString(),
  };
}

async function runColdStartBootstrap(db: Db): Promise<void> {
  if (globalCache._orderflowBootstrapped) return;
  globalCache._orderflowBootstrapped = true;

  const defaults = getDefaultSettings();
  await Promise.allSettled([
    db
      .collection<AppSettings>('settings')
      .updateOne({ _id: 'global' }, { $setOnInsert: defaults }, { upsert: true }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('orders').createIndex({ invoice: 1 }, { unique: true }),
    db.collection('orders').createIndex({ createdAt: -1 }),
    db.collection('orders').createIndex({ updatedAt: -1 }),
    db.collection('orders').createIndex({ status: 1 }),
    db.collection('products').createIndex({ createdAt: -1 }),
  ]);
}

export async function getMongoDb(): Promise<Db> {
  if (globalCache._orderflowMongoDb) {
    return globalCache._orderflowMongoDb;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri || uri.includes('<username>') || uri.includes('<password>')) {
    throw new Error(
      'MONGODB_URI is not configured on the backend server. Set MONGODB_URI in your serverless environment variables.'
    );
  }

  if (!globalCache._orderflowMongoInitPromise) {
    globalCache._orderflowMongoInitPromise = (async () => {
      try {
        const client = new MongoClient(uri, {
          maxPoolSize: 10,
          minPoolSize: 0,
          maxIdleTimeMS: 30_000,
          serverSelectionTimeoutMS: 5000,
          connectTimeoutMS: 5000,
          socketTimeoutMS: 12_000,
        });
        await client.connect();
        const db = client.db(getDbName());
        globalCache._orderflowMongoClient = client;
        globalCache._orderflowMongoDb = db;
        // Run index & settings bootstrap in background on cold start so first request stays fast
        runColdStartBootstrap(db).catch(() => {});
        return db;
      } catch (err) {
        globalCache._orderflowMongoInitPromise = undefined;
        throw err;
      }
    })();
  }

  return globalCache._orderflowMongoInitPromise;
}

export function generateId(): string {
  return new ObjectId().toHexString();
}

export function sanitizeClientId(rawId?: unknown): string {
  if (typeof rawId === 'string' && /^[a-fA-F0-9]{24}$/.test(rawId.trim())) {
    return rawId.trim().toLowerCase();
  }
  return generateId();
}

export function sanitizeUser(user: StoredUser): User {
  const { passwordHash: _removed, ...safe } = user;
  return safe;
}

export function sanitizeSettings(settings: AppSettings, isAdmin: boolean): AppSettings {
  const defaults = getDefaultSettings();
  const hasCreds = Boolean(
    settings.steadfastApiKey?.trim() && settings.steadfastSecretKey?.trim()
  );
  if (isAdmin) {
    return {
      ...defaults,
      ...settings,
      hasSteadfastCredentials: hasCreds,
    };
  }
  return {
    ...defaults,
    ...settings,
    steadfastApiKey: undefined,
    steadfastSecretKey: undefined,
    hasSteadfastCredentials: hasCreds,
  };
}

export const dbStore = {
  getQuickHealth(): DatabaseHealth {
    const dbName = getDbName();
    return {
      mode: 'mongodb',
      dbName,
      connected: true,
      message: `Connected to MongoDB (${dbName}) via serverless API`,
    };
  },

  async getHealth(): Promise<DatabaseHealth> {
    const db = await getMongoDb();
    const dbName = getDbName();
    const [users, products, orders] = await Promise.all([
      db.collection('users').estimatedDocumentCount(),
      db.collection('products').estimatedDocumentCount(),
      db.collection('orders').estimatedDocumentCount(),
    ]);
    return {
      mode: 'mongodb',
      dbName,
      connected: true,
      message: `Connected to MongoDB (${dbName}) via serverless API`,
      counts: { users, products, orders },
    };
  },

  async ensureAdminSeededIfNeeded(): Promise<boolean> {
    const db = await getMongoDb();
    const usersCol = db.collection<StoredUser>('users');
    const existingAdmin = await usersCol.findOne({ role: 'admin' }, { projection: { _id: 1 } });
    if (existingAdmin) return true;

    const envAdmin = await buildEnvAdmin();
    if (!envAdmin) return false;

    const byEmail = await usersCol.findOne({ email: envAdmin.email }, { projection: { _id: 1 } });
    if (!byEmail) {
      await usersCol.insertOne(envAdmin);
    }
    return true;
  },

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const db = await getMongoDb();
    return db.collection<StoredUser>('users').findOne({ email: email.trim().toLowerCase() });
  },

  async findUserById(id: string): Promise<StoredUser | null> {
    const db = await getMongoDb();
    return db.collection<StoredUser>('users').findOne({ _id: id });
  },

  async listUsers(): Promise<User[]> {
    const db = await getMongoDb();
    const rows = await db
      .collection<StoredUser>('users')
      .find({}, { projection: { passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    return rows as unknown as User[];
  },

  async createUser(user: StoredUser): Promise<User> {
    const db = await getMongoDb();
    await db.collection<StoredUser>('users').insertOne(user);
    return sanitizeUser(user);
  },

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<User | null> {
    const db = await getMongoDb();
    const res = await db
      .collection<StoredUser>('users')
      .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
    return res ? sanitizeUser(res) : null;
  },

  async deleteUser(id: string): Promise<boolean> {
    const db = await getMongoDb();
    const res = await db.collection<StoredUser>('users').deleteOne({ _id: id });
    return res.deletedCount > 0;
  },

  // --- PRODUCTS ---
  async listProducts(onlyActive = false): Promise<Product[]> {
    const db = await getMongoDb();
    const query = onlyActive ? { active: true } : {};
    return db.collection<Product>('products').find(query).sort({ createdAt: -1 }).toArray();
  },

  async createProduct(product: Product): Promise<Product> {
    const db = await getMongoDb();
    await db
      .collection<Product>('products')
      .updateOne({ _id: product._id }, { $setOnInsert: product }, { upsert: true });
    const stored = await db.collection<Product>('products').findOne({ _id: product._id });
    return stored || product;
  },

  async updateProduct(id: string, patch: Partial<Product>): Promise<Product | null> {
    const db = await getMongoDb();
    return db
      .collection<Product>('products')
      .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
  },

  async deleteProduct(id: string): Promise<boolean> {
    const db = await getMongoDb();
    const res = await db.collection<Product>('products').deleteOne({ _id: id });
    return res.deletedCount > 0;
  },

  // --- ORDERS ---
  async listOrders(filter?: {
    status?: string;
    search?: string;
    createdBy?: string;
    limit?: number;
  }): Promise<Order[]> {
    const db = await getMongoDb();
    const query: Record<string, unknown> = {};
    if (filter?.status && filter.status !== 'all') {
      if (filter.status === 'pending' || filter.status === 'placed') {
        query.status = filter.status;
      } else {
        query.delivery_status = filter.status;
      }
    }
    if (filter?.createdBy) {
      query.createdBy = filter.createdBy;
    }

    let rows = await db
      .collection<Order>('orders')
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter?.limit ?? 500)
      .toArray();

    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      rows = rows.filter((o) => {
        const prodNames = o.products.map((p) => p.name.toLowerCase()).join(' ');
        return (
          o.recipient_name.toLowerCase().includes(q) ||
          o.recipient_phone.toLowerCase().includes(q) ||
          o.recipient_address.toLowerCase().includes(q) ||
          o.invoice.toLowerCase().includes(q) ||
          (o.tracking_code || '').toLowerCase().includes(q) ||
          String(o.consignment_id || '').includes(q) ||
          (o.manualProductText || '').toLowerCase().includes(q) ||
          prodNames.includes(q) ||
          o.createdByName.toLowerCase().includes(q)
        );
      });
    }

    return rows;
  },

  async findOrderById(id: string): Promise<Order | null> {
    const db = await getMongoDb();
    return db.collection<Order>('orders').findOne({ _id: id });
  },

  async findOrdersByIds(ids: string[]): Promise<Order[]> {
    const db = await getMongoDb();
    return db.collection<Order>('orders').find({ _id: { $in: ids } }).toArray();
  },

  async findOrderByInvoice(invoice: string): Promise<Order | null> {
    const db = await getMongoDb();
    return db.collection<Order>('orders').findOne({ invoice });
  },

  async createOrders(orders: Order[]): Promise<Order[]> {
    const db = await getMongoDb();
    const col = db.collection<Order>('orders');
    if (orders.length === 1) {
      await col.updateOne({ _id: orders[0]._id }, { $setOnInsert: orders[0] }, { upsert: true });
      const stored = await col.findOne({ _id: orders[0]._id });
      return stored ? [stored] : orders;
    }
    if (orders.length > 1) {
      await col.bulkWrite(
        orders.map((o) => ({
          updateOne: {
            filter: { _id: o._id },
            update: { $setOnInsert: o },
            upsert: true,
          },
        })),
        { ordered: false }
      );
      const ids = orders.map((o) => o._id);
      return col.find({ _id: { $in: ids } }).sort({ createdAt: -1 }).toArray();
    }
    return [];
  },

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    const db = await getMongoDb();
    return db
      .collection<Order>('orders')
      .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
  },

  async deleteOrder(id: string): Promise<boolean> {
    const db = await getMongoDb();
    const res = await db.collection<Order>('orders').deleteOne({ _id: id });
    return res.deletedCount > 0;
  },

  // --- SETTINGS ---
  async getSettings(bypassCache = false): Promise<AppSettings> {
    const cached = globalCache._orderflowSettingsCache;
    if (!bypassCache && cached && Date.now() - cached.fetchedAt < SETTINGS_CACHE_TTL_MS) {
      return cached.data;
    }

    const db = await getMongoDb();
    const doc = await db.collection<AppSettings>('settings').findOne({ _id: 'global' });
    const merged: AppSettings = { ...getDefaultSettings(), ...(doc || {}) };
    merged.hasSteadfastCredentials = Boolean(
      merged.steadfastApiKey?.trim() && merged.steadfastSecretKey?.trim()
    );
    globalCache._orderflowSettingsCache = { data: merged, fetchedAt: Date.now() };
    return merged;
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings(true);
    const next: AppSettings = {
      ...current,
      ...patch,
      _id: 'global',
      updatedAt: new Date().toISOString(),
    };
    next.hasSteadfastCredentials = Boolean(
      next.steadfastApiKey?.trim() && next.steadfastSecretKey?.trim()
    );

    const db = await getMongoDb();
    await db
      .collection<AppSettings>('settings')
      .updateOne({ _id: 'global' }, { $set: next }, { upsert: true });

    globalCache._orderflowSettingsCache = { data: next, fetchedAt: Date.now() };
    return next;
  },
};
