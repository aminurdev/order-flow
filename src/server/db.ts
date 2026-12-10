import fs from 'node:fs';
import path from 'node:path';
import { Db, MongoClient, ObjectId } from 'mongodb';
import {
  AppSettings,
  DatabaseHealth,
  Order,
  Product,
  User,
} from '@/types/models';
import { hashPassword } from './auth';

export interface StoredUser extends User {
  passwordHash: string;
}

interface LocalDbSchema {
  users: StoredUser[];
  products: Product[];
  orders: Order[];
  settings: AppSettings;
}

const DEFAULT_DB_NAME = process.env.MONGODB_DB_NAME || 'order_automation';
const LOCAL_DB_FILE = path.join(process.cwd(), '.order-automation-data.json');

export const DEFAULT_SETTINGS: AppSettings = {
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
  autoCalculateCodFromProducts: true,
  defaultDeliveryCharge: 0,
  invoicePrefix: 'ORD',
  steadfastBaseUrl: process.env.STEADFAST_BASE_URL || 'https://portal.packzy.com/api/v1',
  steadfastApiKey: process.env.STEADFAST_API_KEY || '',
  steadfastSecretKey: process.env.STEADFAST_SECRET_KEY || '',
  hasSteadfastCredentials: Boolean(
    process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY
  ),
  updatedAt: new Date().toISOString(),
};

function createSeedData(): LocalDbSchema {
  const now = new Date().toISOString();
  const adminId = new ObjectId().toHexString();
  const staffId = new ObjectId().toHexString();
  const prod1Id = new ObjectId().toHexString();
  const prod2Id = new ObjectId().toHexString();
  const prod3Id = new ObjectId().toHexString();

  return {
    users: [
      {
        _id: adminId,
        name: 'System Admin',
        email: 'admin@orderflow.app',
        phone: '01700000000',
        role: 'admin',
        active: true,
        passwordHash: hashPassword('admin123'),
        createdAt: now,
      },
      {
        _id: staffId,
        name: 'Call Center Agent',
        email: 'agent@orderflow.app',
        phone: '01711111111',
        role: 'user',
        active: true,
        passwordHash: hashPassword('agent123'),
        createdAt: now,
        createdBy: adminId,
      },
    ],
    products: [
      {
        _id: prod1Id,
        name: 'Premium Cotton Panjabi',
        sku: 'PNJ-001',
        price: 1450,
        category: 'Apparel',
        stock: 48,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: prod2Id,
        name: 'Organic Sundarban Honey (500g)',
        sku: 'HNY-500',
        price: 850,
        category: 'Food & Organic',
        stock: 120,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: prod3Id,
        name: 'Smart Wireless Earbuds Pro',
        sku: 'ELC-204',
        price: 1290,
        category: 'Electronics',
        stock: 35,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    orders: [
      {
        _id: new ObjectId().toHexString(),
        invoice: 'ORD-2026-1001',
        recipient_name: 'Tanvir Ahmed',
        recipient_phone: '01712345678',
        recipient_address: 'Flat #A1, House #17/1, Road #3/A, Dhanmondi, Dhaka-1209',
        cod_amount: 1510,
        products: [
          {
            productId: prod1Id,
            name: 'Premium Cotton Panjabi',
            price: 1450,
            quantity: 1,
          },
        ],
        manualProductText: 'Size L, Navy Blue',
        note: 'Call before delivery after 3 PM',
        source: 'call',
        status: 'pending',
        consignment_id: null,
        tracking_code: null,
        delivery_status: null,
        placedAt: null,
        placedBy: null,
        placedByName: null,
        createdBy: staffId,
        createdByName: 'Call Center Agent',
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new ObjectId().toHexString(),
        invoice: 'ORD-2026-1002',
        recipient_name: 'Nusrat Jahan',
        recipient_phone: '01819876543',
        recipient_address: 'House 22, Road 7, Sector 4, Uttara, Dhaka-1230',
        cod_amount: 1700,
        products: [
          {
            productId: prod2Id,
            name: 'Organic Sundarban Honey (500g)',
            price: 850,
            quantity: 2,
          },
        ],
        manualProductText: '',
        note: 'Messenger order — fragile jar packaging',
        source: 'message',
        status: 'pending',
        consignment_id: null,
        tracking_code: null,
        delivery_status: null,
        placedAt: null,
        placedBy: null,
        placedByName: null,
        createdBy: staffId,
        createdByName: 'Call Center Agent',
        createdAt: now,
        updatedAt: now,
      },
    ],
    settings: { ...DEFAULT_SETTINGS },
  };
}

// Global cache across HMR reloads
const globalCache = globalThis as unknown as {
  _mongoClient?: MongoClient;
  _mongoDb?: Db;
  _mongoInitPromise?: Promise<Db | null>;
  _mongoLastError?: string;
  _localDb?: LocalDbSchema;
};

function readLocalDb(): LocalDbSchema {
  if (globalCache._localDb) return globalCache._localDb;
  try {
    if (fs.existsSync(LOCAL_DB_FILE)) {
      const raw = fs.readFileSync(LOCAL_DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as LocalDbSchema;
      if (parsed && Array.isArray(parsed.users)) {
        globalCache._localDb = {
          users: parsed.users,
          products: parsed.products || [],
          orders: parsed.orders || [],
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        };
        return globalCache._localDb;
      }
    }
  } catch {
    // Fall through and recreate seed
  }
  const seeded = createSeedData();
  writeLocalDb(seeded);
  return seeded;
}

function writeLocalDb(data: LocalDbSchema): void {
  globalCache._localDb = data;
  try {
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Keep in-memory if filesystem is read-only (e.g. serverless edge)
  }
}

async function seedMongoIfEmpty(db: Db): Promise<void> {
  const usersCol = db.collection<StoredUser>('users');
  const count = await usersCol.countDocuments();
  if (count === 0) {
    const seed = createSeedData();
    await usersCol.insertMany(seed.users);
    await db.collection<Product>('products').insertMany(seed.products);
    await db.collection<Order>('orders').insertMany(seed.orders);
    await db.collection<AppSettings>('settings').updateOne(
      { _id: 'global' },
      { $setOnInsert: seed.settings },
      { upsert: true }
    );
  } else {
    await db.collection<AppSettings>('settings').updateOne(
      { _id: 'global' },
      { $setOnInsert: DEFAULT_SETTINGS },
      { upsert: true }
    );
  }

  // Ensure useful indexes
  await Promise.allSettled([
    usersCol.createIndex({ email: 1 }, { unique: true }),
    db.collection('orders').createIndex({ invoice: 1 }, { unique: true }),
    db.collection('orders').createIndex({ createdAt: -1 }),
    db.collection('orders').createIndex({ status: 1 }),
    db.collection('products').createIndex({ name: 1 }),
  ]);
}

export async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri || uri.includes('<username>') || uri.includes('<password>')) {
    return null;
  }

  if (globalCache._mongoDb) {
    return globalCache._mongoDb;
  }

  if (!globalCache._mongoInitPromise) {
    globalCache._mongoInitPromise = (async () => {
      try {
        const client = new MongoClient(uri, {
          serverSelectionTimeoutMS: 5000,
          connectTimeoutMS: 5000,
        });
        await client.connect();
        const db = client.db(DEFAULT_DB_NAME);
        await seedMongoIfEmpty(db);
        globalCache._mongoClient = client;
        globalCache._mongoDb = db;
        globalCache._mongoLastError = undefined;
        return db;
      } catch (err: any) {
        globalCache._mongoLastError = err?.message || 'MongoDB connection failed';
        globalCache._mongoInitPromise = undefined;
        return null;
      }
    })();
  }

  return globalCache._mongoInitPromise;
}

export function generateId(): string {
  return new ObjectId().toHexString();
}

export function sanitizeUser(user: StoredUser): User {
  const { passwordHash: _removed, ...safe } = user;
  return safe;
}

export function sanitizeSettings(settings: AppSettings, isAdmin: boolean): AppSettings {
  const hasCreds = Boolean(
    settings.steadfastApiKey?.trim() && settings.steadfastSecretKey?.trim()
  );
  if (isAdmin) {
    return {
      ...DEFAULT_SETTINGS,
      ...settings,
      hasSteadfastCredentials: hasCreds,
    };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    steadfastApiKey: undefined,
    steadfastSecretKey: undefined,
    hasSteadfastCredentials: hasCreds,
  };
}

export const dbStore = {
  async getHealth(): Promise<DatabaseHealth> {
    const db = await getMongoDb();
    if (db) {
      const [users, products, orders] = await Promise.all([
        db.collection('users').countDocuments(),
        db.collection('products').countDocuments(),
        db.collection('orders').countDocuments(),
      ]);
      return {
        mode: 'mongodb',
        dbName: DEFAULT_DB_NAME,
        connected: true,
        message: `Connected directly to MongoDB (${DEFAULT_DB_NAME})`,
        counts: { users, products, orders },
      };
    }

    const local = readLocalDb();
    return {
      mode: 'local',
      dbName: 'local-json-store',
      connected: true,
      message: globalCache._mongoLastError
        ? `Local fallback active (MongoDB error: ${globalCache._mongoLastError})`
        : 'Local mode active — set MONGODB_URI in .env to connect directly to MongoDB',
      counts: {
        users: local.users.length,
        products: local.products.length,
        orders: local.orders.length,
      },
    };
  },

  // --- USERS ---
  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const db = await getMongoDb();
    if (db) {
      return db.collection<StoredUser>('users').findOne({ email: normalized });
    }
    const local = readLocalDb();
    return local.users.find((u) => u.email.toLowerCase() === normalized) || null;
  },

  async findUserById(id: string): Promise<StoredUser | null> {
    const db = await getMongoDb();
    if (db) {
      return db.collection<StoredUser>('users').findOne({ _id: id });
    }
    const local = readLocalDb();
    return local.users.find((u) => u._id === id) || null;
  },

  async listUsers(): Promise<User[]> {
    const db = await getMongoDb();
    if (db) {
      const rows = await db
        .collection<StoredUser>('users')
        .find({})
        .sort({ createdAt: -1 })
        .toArray();
      return rows.map(sanitizeUser);
    }
    const local = readLocalDb();
    return [...local.users]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(sanitizeUser);
  },

  async createUser(user: StoredUser): Promise<User> {
    const db = await getMongoDb();
    if (db) {
      await db.collection<StoredUser>('users').insertOne(user);
      return sanitizeUser(user);
    }
    const local = readLocalDb();
    local.users.unshift(user);
    writeLocalDb(local);
    return sanitizeUser(user);
  },

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<User | null> {
    const db = await getMongoDb();
    if (db) {
      const res = await db
        .collection<StoredUser>('users')
        .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
      return res ? sanitizeUser(res) : null;
    }
    const local = readLocalDb();
    const idx = local.users.findIndex((u) => u._id === id);
    if (idx === -1) return null;
    local.users[idx] = { ...local.users[idx], ...patch };
    writeLocalDb(local);
    return sanitizeUser(local.users[idx]);
  },

  async deleteUser(id: string): Promise<boolean> {
    const db = await getMongoDb();
    if (db) {
      const res = await db.collection<StoredUser>('users').deleteOne({ _id: id });
      return res.deletedCount > 0;
    }
    const local = readLocalDb();
    const before = local.users.length;
    local.users = local.users.filter((u) => u._id !== id);
    writeLocalDb(local);
    return local.users.length < before;
  },

  // --- PRODUCTS ---
  async listProducts(onlyActive = false): Promise<Product[]> {
    const db = await getMongoDb();
    if (db) {
      const query = onlyActive ? { active: true } : {};
      return db.collection<Product>('products').find(query).sort({ createdAt: -1 }).toArray();
    }
    const local = readLocalDb();
    return local.products
      .filter((p) => (onlyActive ? p.active : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createProduct(product: Product): Promise<Product> {
    const db = await getMongoDb();
    if (db) {
      await db.collection<Product>('products').insertOne(product);
      return product;
    }
    const local = readLocalDb();
    local.products.unshift(product);
    writeLocalDb(local);
    return product;
  },

  async updateProduct(id: string, patch: Partial<Product>): Promise<Product | null> {
    const db = await getMongoDb();
    if (db) {
      return db
        .collection<Product>('products')
        .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
    }
    const local = readLocalDb();
    const idx = local.products.findIndex((p) => p._id === id);
    if (idx === -1) return null;
    local.products[idx] = { ...local.products[idx], ...patch };
    writeLocalDb(local);
    return local.products[idx];
  },

  async deleteProduct(id: string): Promise<boolean> {
    const db = await getMongoDb();
    if (db) {
      const res = await db.collection<Product>('products').deleteOne({ _id: id });
      return res.deletedCount > 0;
    }
    const local = readLocalDb();
    const before = local.products.length;
    local.products = local.products.filter((p) => p._id !== id);
    writeLocalDb(local);
    return local.products.length < before;
  },

  // --- ORDERS ---
  async listOrders(filter?: {
    status?: string;
    search?: string;
    createdBy?: string;
  }): Promise<Order[]> {
    const db = await getMongoDb();
    let rows: Order[];

    if (db) {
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
      rows = await db
        .collection<Order>('orders')
        .find(query)
        .sort({ createdAt: -1 })
        .limit(500)
        .toArray();
    } else {
      const local = readLocalDb();
      rows = [...local.orders]
        .filter((o) => {
          if (filter?.createdBy && o.createdBy !== filter.createdBy) return false;
          if (filter?.status && filter.status !== 'all') {
            if (filter.status === 'pending' || filter.status === 'placed') {
              return o.status === filter.status;
            }
            return o.delivery_status === filter.status;
          }
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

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
    if (db) {
      return db.collection<Order>('orders').findOne({ _id: id });
    }
    const local = readLocalDb();
    return local.orders.find((o) => o._id === id) || null;
  },

  async findOrdersByIds(ids: string[]): Promise<Order[]> {
    const db = await getMongoDb();
    if (db) {
      return db.collection<Order>('orders').find({ _id: { $in: ids } }).toArray();
    }
    const local = readLocalDb();
    const set = new Set(ids);
    return local.orders.filter((o) => set.has(o._id));
  },

  async findOrderByInvoice(invoice: string): Promise<Order | null> {
    const db = await getMongoDb();
    if (db) {
      return db.collection<Order>('orders').findOne({ invoice });
    }
    const local = readLocalDb();
    return local.orders.find((o) => o.invoice === invoice) || null;
  },

  async createOrders(orders: Order[]): Promise<Order[]> {
    const db = await getMongoDb();
    if (db) {
      if (orders.length === 1) {
        await db.collection<Order>('orders').insertOne(orders[0]);
      } else if (orders.length > 1) {
        await db.collection<Order>('orders').insertMany(orders);
      }
      return orders;
    }
    const local = readLocalDb();
    local.orders = [...orders, ...local.orders];
    writeLocalDb(local);
    return orders;
  },

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    const db = await getMongoDb();
    if (db) {
      return db
        .collection<Order>('orders')
        .findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
    }
    const local = readLocalDb();
    const idx = local.orders.findIndex((o) => o._id === id);
    if (idx === -1) return null;
    local.orders[idx] = { ...local.orders[idx], ...patch };
    writeLocalDb(local);
    return local.orders[idx];
  },

  async deleteOrder(id: string): Promise<boolean> {
    const db = await getMongoDb();
    if (db) {
      const res = await db.collection<Order>('orders').deleteOne({ _id: id });
      return res.deletedCount > 0;
    }
    const local = readLocalDb();
    const before = local.orders.length;
    local.orders = local.orders.filter((o) => o._id !== id);
    writeLocalDb(local);
    return local.orders.length < before;
  },

  // --- SETTINGS ---
  async getSettings(): Promise<AppSettings> {
    const db = await getMongoDb();
    if (db) {
      const doc = await db.collection<AppSettings>('settings').findOne({ _id: 'global' });
      const merged = { ...DEFAULT_SETTINGS, ...(doc || {}) };
      merged.hasSteadfastCredentials = Boolean(
        merged.steadfastApiKey?.trim() && merged.steadfastSecretKey?.trim()
      );
      return merged;
    }
    const local = readLocalDb();
    const merged = { ...DEFAULT_SETTINGS, ...(local.settings || {}) };
    merged.hasSteadfastCredentials = Boolean(
      merged.steadfastApiKey?.trim() && merged.steadfastSecretKey?.trim()
    );
    return merged;
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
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
    if (db) {
      await db
        .collection<AppSettings>('settings')
        .updateOne({ _id: 'global' }, { $set: next }, { upsert: true });
      return next;
    }
    const local = readLocalDb();
    local.settings = next;
    writeLocalDb(local);
    return next;
  },
};
