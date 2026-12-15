import {
  AppSettings,
  DatabaseHealth,
  FraudCheckResult,
  Order,
  OrderProductItem,
  OrderSource,
  Product,
  SteadFastDeliveryStatus,
  SteadFastParcelStates,
  SteadFastPayment,
  SteadFastPingResponse,
  SteadFastReturnRequest,
  SteadFastStats,
  SteadFastTrackingEvent,
  User,
  UserRole,
} from '@/types/models';
import { generateInvoiceId } from '@/utils/order-parser';
import { generateClientObjectId, localDb } from './local-db';

const TEST_ADMIN_ID = '65f000000000000000000001';
const TEST_STAFF_ID = '65f000000000000000000002';

export function buildDefaultTestSettings(): AppSettings {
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
    invoicePrefix: 'TEST',
    steadfastBaseUrl: 'local://test-sqlite',
    steadfastApiKey: 'TEST-LOCAL-API-KEY',
    steadfastSecretKey: 'TEST-LOCAL-SECRET-KEY',
    hasSteadfastCredentials: true,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTestHealth(counts: {
  users: number;
  products: number;
  orders: number;
}): DatabaseHealth {
  return {
    mode: 'local',
    dbName: localDb.getDbName(),
    connected: true,
    message: 'Test Mode active — all operations run locally on isolated Test SQLite DB with no restrictions.',
    counts,
  };
}

function createStarterTestData() {
  const nowMs = Date.now();
  const iso = (offsetMinutes: number) => new Date(nowMs - offsetMinutes * 60_000).toISOString();

  const adminUser: User = {
    _id: TEST_ADMIN_ID,
    name: 'Test Admin',
    email: 'test@orderflow.local',
    phone: '01700000000',
    role: 'admin',
    active: true,
    createdAt: iso(1440),
  };

  const staffUser: User = {
    _id: TEST_STAFF_ID,
    name: 'Demo Staff',
    email: 'staff@orderflow.local',
    phone: '01800000000',
    role: 'user',
    active: true,
    createdAt: iso(1200),
    createdBy: TEST_ADMIN_ID,
  };

  const p1Id = '65f000000000000000000101';
  const p2Id = '65f000000000000000000102';
  const p3Id = '65f000000000000000000103';
  const p4Id = '65f000000000000000000104';

  const products: Product[] = [
    {
      _id: p1Id,
      name: 'Premium Cotton Panjabi',
      sku: 'PNJ-101',
      price: 1450,
      category: 'Apparel',
      active: true,
      createdAt: iso(720),
      updatedAt: iso(720),
    },
    {
      _id: p2Id,
      name: 'Classic Polo T-Shirt',
      sku: 'POL-202',
      price: 650,
      category: 'Apparel',
      active: true,
      createdAt: iso(700),
      updatedAt: iso(700),
    },
    {
      _id: p3Id,
      name: 'Leather Wallet Slim',
      sku: 'WLT-303',
      price: 850,
      category: 'Accessories',
      active: true,
      createdAt: iso(680),
      updatedAt: iso(680),
    },
    {
      _id: p4Id,
      name: 'Wireless Earbuds Pro',
      sku: 'EAR-404',
      price: 1950,
      category: 'Electronics',
      active: true,
      createdAt: iso(660),
      updatedAt: iso(660),
    },
  ];

  const orders: Order[] = [
    {
      _id: '65f000000000000000000201',
      invoice: 'TEST-2601-1001',
      recipient_name: 'Nusrat Jahan',
      recipient_phone: '01712345678',
      recipient_address: 'House 14, Road 3, Mirpur 10, Dhaka',
      cod_amount: 1450,
      weight: 0.5,
      delivery_type: 0,
      exchange: false,
      products: [{ productId: p1Id, name: 'Premium Cotton Panjabi', price: 1450, quantity: 1 }],
      manualProductText: '',
      note: 'Call before delivery',
      source: 'message',
      status: 'pending',
      consignment_id: null,
      tracking_code: null,
      tracking_link: null,
      delivery_status: null,
      service_alert: null,
      placedAt: null,
      placedBy: null,
      placedByName: null,
      createdBy: TEST_ADMIN_ID,
      createdByName: adminUser.name,
      createdAt: iso(45),
      updatedAt: iso(45),
    },
    {
      _id: '65f000000000000000000202',
      invoice: 'TEST-2601-1002',
      recipient_name: 'Tanvir Ahmed',
      recipient_phone: '01819876543',
      recipient_address: 'Flat 4B, Dhanmondi 27, Dhaka',
      cod_amount: 1500,
      weight: 0.5,
      delivery_type: 0,
      exchange: false,
      products: [
        { productId: p2Id, name: 'Classic Polo T-Shirt', price: 650, quantity: 1 },
        { productId: p3Id, name: 'Leather Wallet Slim', price: 850, quantity: 1 },
      ],
      manualProductText: '',
      note: 'Afternoon delivery preferred',
      source: 'call',
      status: 'pending',
      consignment_id: null,
      tracking_code: null,
      tracking_link: null,
      delivery_status: null,
      service_alert: null,
      placedAt: null,
      placedBy: null,
      placedByName: null,
      createdBy: TEST_STAFF_ID,
      createdByName: staffUser.name,
      createdAt: iso(90),
      updatedAt: iso(90),
    },
    {
      _id: '65f000000000000000000203',
      invoice: 'TEST-2601-1003',
      recipient_name: 'Farhana Akter',
      recipient_phone: '01911223344',
      recipient_address: 'Sector 7, Road 12, Uttara, Dhaka',
      cod_amount: 1950,
      weight: 0.5,
      delivery_type: 0,
      exchange: false,
      products: [{ productId: p4Id, name: 'Wireless Earbuds Pro', price: 1950, quantity: 1 }],
      manualProductText: '',
      note: 'Fragile electronics',
      source: 'message',
      status: 'placed',
      consignment_id: 9014201,
      tracking_code: 'TEST8A4F2C',
      tracking_link: 'https://steadfast.com.bd/tl/TEST8A4F2C',
      delivery_status: 'pending',
      service_alert: null,
      placedAt: iso(150),
      placedBy: TEST_ADMIN_ID,
      placedByName: adminUser.name,
      createdBy: TEST_ADMIN_ID,
      createdByName: adminUser.name,
      createdAt: iso(180),
      updatedAt: iso(150),
    },
  ];

  const users = [adminUser, staffUser];
  const settings = buildDefaultTestSettings();
  const health = buildTestHealth({
    users: users.length,
    products: products.length,
    orders: orders.length,
  });

  return {
    user: adminUser,
    users,
    products,
    orders,
    settings,
    health,
    syncedAt: new Date().toISOString(),
  };
}

function assertTestDbMode(): void {
  if (localDb.getMode() !== 'test') {
    throw new Error('Test Mode service blocked: localDb is not in test mode.');
  }
}

function nextSimulatedStatus(
  current: SteadFastDeliveryStatus | null | undefined
): SteadFastDeliveryStatus {
  if (!current || current === 'in_review') return 'pending';
  if (current === 'pending' || current === 'hold') return 'delivered';
  return current;
}

function generateTestTrackingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TEST${suffix}`;
}

function generateTestConsignmentId(): number {
  return 9_000_000 + Math.floor(10_000 + Math.random() * 890_000);
}

/**
 * Ensures the isolated Test SQLite DB (`orderflow_test_v1.db`) has starter data
 * when entering Test Mode for the first time.
 */
export async function hydrateOrSeedTestDb() {
  assertTestDbMode();
  const existing = await localDb.hydrateSnapshot();
  if (existing.user) {
    const mergedSettings: AppSettings = {
      ...buildDefaultTestSettings(),
      ...(existing.settings || {}),
      hasSteadfastCredentials: true,
    };
    const health = buildTestHealth({
      users: existing.users.length || 1,
      products: existing.products.length,
      orders: existing.orders.length,
    });
    return {
      ...existing,
      user: { ...existing.user, role: 'admin' as UserRole },
      settings: mergedSettings,
      health,
    };
  }

  const seed = createStarterTestData();
  await localDb.saveFullSyncSnapshot({
    user: seed.user,
    settings: seed.settings,
    health: seed.health,
    orders: seed.orders,
    products: seed.products,
    users: seed.users,
    syncedAt: seed.syncedAt,
  });

  return {
    user: seed.user,
    settings: seed.settings,
    health: seed.health,
    orders: seed.orders,
    drafts: [] as Order[],
    products: seed.products,
    users: seed.users,
    lastSyncedAt: seed.syncedAt,
    pendingSyncCount: 0,
  };
}

/**
 * Wipes ONLY the isolated Test SQLite DB and re-seeds clean starter data.
 * Never touches the live database or live auth token.
 */
export async function resetTestDatabase() {
  assertTestDbMode();
  await localDb.clearAll();
  return hydrateOrSeedTestDb();
}

export const testModeApi = {
  async getHealth(): Promise<DatabaseHealth> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const health = buildTestHealth({
      users: snap.users.length,
      products: snap.products.length,
      orders: snap.orders.length,
    });
    await localDb.saveSessionMeta({ health });
    return health;
  },

  async syncAll() {
    const snap = await hydrateOrSeedTestDb();
    return {
      user: snap.user,
      settings: snap.settings,
      health: snap.health,
      orders: snap.orders,
      products: snap.products,
      users: snap.users,
      syncedAt: new Date().toISOString(),
    };
  },

  async listUsers(): Promise<User[]> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    return snap.users;
  },

  async createUser(payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
  }): Promise<User> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const email = payload.email.trim().toLowerCase();
    if (snap.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('A test user with this email already exists.');
    }
    const created: User = {
      _id: generateClientObjectId(),
      name: payload.name.trim(),
      email,
      phone: payload.phone.trim(),
      role: payload.role,
      active: true,
      createdAt: new Date().toISOString(),
      createdBy: snap.user?._id || TEST_ADMIN_ID,
    };
    await localDb.upsertUser(created);
    return created;
  },

  async updateUser(payload: {
    id: string;
    name?: string;
    phone?: string;
    role?: UserRole;
    active?: boolean;
    password?: string;
  }): Promise<User> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const existing = snap.users.find((u) => u._id === payload.id);
    if (!existing) throw new Error('User not found in Test DB.');
    const updated: User = {
      ...existing,
      ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
      ...(payload.phone !== undefined ? { phone: payload.phone.trim() } : {}),
      ...(payload.role !== undefined ? { role: payload.role } : {}),
      ...(payload.active !== undefined ? { active: payload.active } : {}),
    };
    await localDb.upsertUser(updated);
    return updated;
  },

  async deleteUser(id: string): Promise<void> {
    assertTestDbMode();
    await localDb.deleteUser(id);
  },

  async listProducts(): Promise<Product[]> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    return snap.products;
  },

  async createProduct(payload: {
    _id?: string;
    name: string;
    sku: string;
    price: number;
    category: string;
    active?: boolean;
    createdAt?: string;
  }): Promise<Product> {
    assertTestDbMode();
    const now = new Date().toISOString();
    const product: Product = {
      _id: payload._id || generateClientObjectId(),
      name: payload.name.trim(),
      sku: payload.sku.trim() || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      price: Math.max(0, Number(payload.price || 0)),
      category: payload.category.trim() || 'General',
      active: payload.active !== false,
      createdAt: payload.createdAt || now,
      updatedAt: now,
    };
    await localDb.upsertProduct(product);
    return product;
  },

  async updateProduct(payload: {
    id: string;
    name?: string;
    sku?: string;
    price?: number;
    category?: string;
    active?: boolean;
  }): Promise<Product> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const existing = snap.products.find((p) => p._id === payload.id);
    if (!existing) throw new Error('Product not found in Test DB.');
    const updated: Product = {
      ...existing,
      ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
      ...(payload.sku !== undefined ? { sku: payload.sku.trim() } : {}),
      ...(payload.price !== undefined ? { price: Math.max(0, Number(payload.price)) } : {}),
      ...(payload.category !== undefined ? { category: payload.category.trim() || 'General' } : {}),
      ...(payload.active !== undefined ? { active: payload.active } : {}),
      updatedAt: new Date().toISOString(),
    };
    await localDb.upsertProduct(updated);
    return updated;
  },

  async deleteProduct(id: string): Promise<void> {
    assertTestDbMode();
    await localDb.deleteProduct(id);
  },

  async listOrders(params?: {
    status?: string;
    search?: string;
    mine?: boolean;
  }): Promise<Order[]> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    let list = snap.orders;
    if (params?.status && params.status !== 'all') {
      list = list.filter((o) =>
        params.status === 'pending' || params.status === 'placed'
          ? o.status === params.status
          : o.delivery_status === params.status
      );
    }
    if (params?.mine && snap.user?._id) {
      list = list.filter((o) => o.createdBy === snap.user?._id);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.recipient_name.toLowerCase().includes(q) ||
          o.recipient_phone.includes(q) ||
          o.invoice.toLowerCase().includes(q) ||
          o.recipient_address.toLowerCase().includes(q)
      );
    }
    return list;
  },

  async getOrder(id: string): Promise<Order> {
    assertTestDbMode();
    const found = (await localDb.getOrderById(id)) || (await localDb.getDraftById(id));
    if (!found) throw new Error('Order not found in Test SQLite DB.');
    return found;
  },

  async createOrders(
    inputs: {
      _id?: string;
      invoice?: string;
      recipient_name: string;
      recipient_phone: string;
      alternative_phone?: string;
      recipient_email?: string;
      recipient_address: string;
      cod_amount: number;
      weight?: number;
      delivery_type?: 0 | 1;
      exchange?: boolean;
      products?: OrderProductItem[];
      manualProductText?: string;
      note?: string;
      rawInput?: string;
      source?: OrderSource;
      createdAt?: string;
    }[]
  ): Promise<{ data: Order[]; count: number }> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const defaultWeight = Number(snap.settings?.defaultOrderWeight ?? 0.5) || 0.5;
    const prefix = snap.settings?.invoicePrefix || 'TEST';
    const now = new Date().toISOString();
    const created: Order[] = inputs.map((item) => ({
      _id: item._id || generateClientObjectId(),
      invoice:
        (item.invoice || '').trim().replace(/[^a-zA-Z0-9_-]/g, '') ||
        generateInvoiceId(prefix),
      recipient_name: (item.recipient_name || 'Test Customer').trim(),
      recipient_phone: (item.recipient_phone || '01700000000').trim(),
      alternative_phone: item.alternative_phone?.trim() || undefined,
      recipient_email: item.recipient_email?.trim() || undefined,
      recipient_address: (item.recipient_address || 'Test Address').trim(),
      cod_amount: Number(item.cod_amount || 0),
      weight:
        item.weight !== undefined && Number(item.weight) > 0
          ? Number(item.weight)
          : defaultWeight,
      delivery_type: item.delivery_type === 1 ? 1 : 0,
      exchange: Boolean(item.exchange),
      products: item.products || [],
      manualProductText: (item.manualProductText || '').trim(),
      note: (item.note || '').trim(),
      rawInput: item.rawInput,
      source: item.source || 'other',
      status: 'pending',
      consignment_id: null,
      tracking_code: null,
      tracking_link: null,
      delivery_status: null,
      service_alert: null,
      placedAt: null,
      placedBy: null,
      placedByName: null,
      createdBy: snap.user?._id || TEST_ADMIN_ID,
      createdByName: snap.user?.name || 'Test Admin',
      createdAt: item.createdAt || now,
      updatedAt: now,
    }));
    await localDb.upsertOrders(created);
    return { data: created, count: created.length };
  },

  async updateOrder(payload: {
    id: string;
    invoice?: string;
    recipient_name?: string;
    recipient_phone?: string;
    alternative_phone?: string;
    recipient_email?: string;
    recipient_address?: string;
    cod_amount?: number;
    weight?: number;
    delivery_type?: 0 | 1;
    exchange?: boolean;
    products?: OrderProductItem[];
    manualProductText?: string;
    note?: string;
    source?: OrderSource;
  }): Promise<Order> {
    assertTestDbMode();
    const existing = await localDb.getOrderById(payload.id);
    if (!existing) throw new Error('Order not found in Test SQLite DB.');
    const updated: Order = {
      ...existing,
      ...(payload.invoice !== undefined ? { invoice: payload.invoice } : {}),
      ...(payload.recipient_name !== undefined ? { recipient_name: payload.recipient_name } : {}),
      ...(payload.recipient_phone !== undefined ? { recipient_phone: payload.recipient_phone } : {}),
      ...(payload.alternative_phone !== undefined
        ? { alternative_phone: payload.alternative_phone }
        : {}),
      ...(payload.recipient_email !== undefined ? { recipient_email: payload.recipient_email } : {}),
      ...(payload.recipient_address !== undefined
        ? { recipient_address: payload.recipient_address }
        : {}),
      ...(payload.cod_amount !== undefined ? { cod_amount: payload.cod_amount } : {}),
      ...(payload.weight !== undefined ? { weight: payload.weight } : {}),
      ...(payload.delivery_type !== undefined ? { delivery_type: payload.delivery_type } : {}),
      ...(payload.exchange !== undefined ? { exchange: payload.exchange } : {}),
      ...(payload.products !== undefined ? { products: payload.products } : {}),
      ...(payload.manualProductText !== undefined
        ? { manualProductText: payload.manualProductText }
        : {}),
      ...(payload.note !== undefined ? { note: payload.note } : {}),
      ...(payload.source !== undefined ? { source: payload.source } : {}),
      updatedAt: new Date().toISOString(),
    };
    await localDb.upsertOrders([updated]);
    return updated;
  },

  async deleteOrder(id: string): Promise<void> {
    assertTestDbMode();
    await localDb.deleteOrder(id);
  },

  async getSettings(): Promise<AppSettings> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    return {
      ...buildDefaultTestSettings(),
      ...(snap.settings || {}),
      hasSteadfastCredentials: true,
    };
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    assertTestDbMode();
    const current = await this.getSettings();
    const next: AppSettings = {
      ...current,
      ...patch,
      hasSteadfastCredentials: true,
      updatedAt: new Date().toISOString(),
    };
    await localDb.saveSessionMeta({ settings: next });
    return next;
  },

  // --- Simulated Local SteadFast Courier APIs ---
  async steadfastPing(): Promise<SteadFastPingResponse> {
    return {
      status: 200,
      message: 'pong (Test Mode)',
      service: 'steadfast-local-sqlite-sim',
      version: 'v1-test',
      time: new Date().toISOString(),
    };
  },

  async steadfastPlaceOrder(orderId: string): Promise<{ message: string; data: Order }> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const existing = await localDb.getOrderById(orderId);
    if (!existing) throw new Error('Order not found in Test SQLite DB.');

    const defaultWeight = Number(snap.settings?.defaultOrderWeight ?? 0.5) || 0.5;
    const now = new Date().toISOString();
    const cid = existing.consignment_id || generateTestConsignmentId();
    const tracking = existing.tracking_code || generateTestTrackingCode();
    const updated: Order = {
      ...existing,
      weight:
        existing.weight !== undefined && Number(existing.weight) > 0
          ? Number(existing.weight)
          : defaultWeight,
      status: 'placed',
      consignment_id: cid,
      tracking_code: tracking,
      tracking_link: `https://steadfast.com.bd/tl/${tracking}`,
      delivery_status: existing.delivery_status || 'in_review',
      placedAt: existing.placedAt || now,
      placedBy: snap.user?._id || TEST_ADMIN_ID,
      placedByName: snap.user?.name || 'Test Admin',
      updatedAt: now,
    };
    await localDb.upsertOrders([updated]);
    return {
      message: 'Test consignment created locally (Test SQLite DB).',
      data: updated,
    };
  },

  async steadfastBulkPlace(orderIds: string[]) {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const defaultWeight = Number(snap.settings?.defaultOrderWeight ?? 0.5) || 0.5;
    const now = new Date().toISOString();
    const idSet = new Set(orderIds);
    const targets = snap.orders.filter((o) => idSet.has(o._id));

    const updatedOrders: Order[] = [];
    const details: {
      invoice: string;
      status: 'success' | 'error';
      consignment_id?: number | null;
      tracking_code?: string | null;
      tracking_link?: string | null;
      error?: string;
    }[] = [];

    for (const order of targets) {
      const cid = order.consignment_id || generateTestConsignmentId();
      const tracking = order.tracking_code || generateTestTrackingCode();
      const upd: Order = {
        ...order,
        weight:
          order.weight !== undefined && Number(order.weight) > 0
            ? Number(order.weight)
            : defaultWeight,
        status: 'placed',
        consignment_id: cid,
        tracking_code: tracking,
        tracking_link: `https://steadfast.com.bd/tl/${tracking}`,
        delivery_status: order.delivery_status || 'in_review',
        placedAt: order.placedAt || now,
        placedBy: snap.user?._id || TEST_ADMIN_ID,
        placedByName: snap.user?.name || 'Test Admin',
        updatedAt: now,
      };
      updatedOrders.push(upd);
      details.push({
        invoice: upd.invoice,
        status: 'success',
        consignment_id: cid,
        tracking_code: tracking,
        tracking_link: upd.tracking_link,
      });
    }

    if (updatedOrders.length > 0) {
      await localDb.upsertOrders(updatedOrders);
    }

    return {
      message: `Placed ${updatedOrders.length} order(s) locally (Test Mode).`,
      placedCount: updatedOrders.length,
      failedCount: 0,
      updatedOrders,
      details,
    };
  },

  async steadfastCheckStatus(params: {
    type: 'cid' | 'cid_with_return' | 'invoice' | 'trackingCode';
    value: string;
    orderId?: string;
  }): Promise<{ delivery_status: SteadFastDeliveryStatus; order: Order | null }> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const val = params.value.trim().toLowerCase();
    const matched =
      (params.orderId ? snap.orders.find((o) => o._id === params.orderId) : undefined) ||
      snap.orders.find(
        (o) =>
          String(o.consignment_id || '').toLowerCase() === val ||
          o.invoice.toLowerCase() === val ||
          (o.tracking_code || '').toLowerCase() === val
      );

    if (!matched) {
      return { delivery_status: 'pending', order: null };
    }

    const nextStatus = nextSimulatedStatus(matched.delivery_status);
    const updated: Order = {
      ...matched,
      delivery_status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await localDb.upsertOrders([updated]);
    return { delivery_status: nextStatus, order: updated };
  },

  async steadfastGetTrackings(invoice: string): Promise<SteadFastTrackingEvent[]> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const matched = snap.orders.find(
      (o) => o.invoice.toLowerCase() === invoice.trim().toLowerCase()
    );
    const cid = matched?.consignment_id || 9014201;
    const baseMs = matched?.placedAt ? new Date(matched.placedAt).getTime() : Date.now() - 3600_000;
    const events: SteadFastTrackingEvent[] = [
      {
        consignment_id: cid,
        tracking_type: 1,
        text: `[Test Mode] Parcel booked locally (${matched?.weight ?? 0.5} kg)`,
        created_at: new Date(baseMs).toISOString(),
      },
    ];
    if (matched?.delivery_status && matched.delivery_status !== 'in_review') {
      events.unshift({
        consignment_id: cid,
        tracking_type: 2,
        text: '[Test Mode] Picked up & sorted at Dhaka Hub',
        created_at: new Date(baseMs + 30 * 60_000).toISOString(),
      });
    }
    if (matched?.delivery_status === 'delivered') {
      events.unshift({
        consignment_id: cid,
        tracking_type: 3,
        text: '[Test Mode] Delivered to recipient (COD collected)',
        created_at: new Date().toISOString(),
      });
    }
    return events;
  },

  async steadfastSyncAllStatuses() {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const activePlaced = snap.orders.filter(
      (o) => o.status === 'placed' && o.delivery_status !== 'delivered'
    );
    const now = new Date().toISOString();
    const updatedOrders: Order[] = activePlaced.map((o) => ({
      ...o,
      delivery_status: nextSimulatedStatus(o.delivery_status),
      updatedAt: now,
    }));
    if (updatedOrders.length > 0) {
      await localDb.upsertOrders(updatedOrders);
    }
    return {
      syncedCount: updatedOrders.length,
      updatedOrders,
      message:
        updatedOrders.length > 0
          ? `[Test Mode] Updated status for ${updatedOrders.length} order(s).`
          : '[Test Mode] All placed orders are up to date.',
    };
  },

  async steadfastGetParcelStates(): Promise<SteadFastParcelStates> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const placed = snap.orders.filter((o) => o.status === 'placed');
    let inReviewCount = 0;
    let inReviewCod = 0;
    let transitCount = 0;
    let transitCod = 0;
    let codCount = 0;
    let codAmt = 0;
    let retCount = 0;

    for (const o of placed) {
      const ds = o.delivery_status || 'in_review';
      const amt = Number(o.cod_amount || 0);
      if (ds === 'in_review') {
        inReviewCount++;
        inReviewCod += amt;
      } else if (ds === 'delivered' || ds === 'delivered_approval_pending') {
        codCount++;
        codAmt += amt;
      } else if (ds.includes('cancel') || ds.includes('return')) {
        retCount++;
      } else {
        transitCount++;
        transitCod += amt;
      }
    }

    return {
      in_review: { count: inReviewCount, cod_amount: inReviewCod },
      delivery_processing: { count: transitCount, cod_amount: transitCod },
      cod_processing: { count: codCount, cod_amount: codAmt },
      return_requests: { count: retCount },
    };
  },

  async steadfastGetStats(): Promise<SteadFastStats> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const placed = snap.orders.filter((o) => o.status === 'placed');
    let totalCod = 0;
    let delCount = 0;
    let delCod = 0;
    let cancelCount = 0;
    let cancelCod = 0;
    let pendCount = 0;
    let pendCod = 0;

    for (const o of placed) {
      const amt = Number(o.cod_amount || 0);
      totalCod += amt;
      const ds = o.delivery_status || 'in_review';
      if (ds === 'delivered') {
        delCount++;
        delCod += amt;
      } else if (ds.includes('cancel')) {
        cancelCount++;
        cancelCod += amt;
      } else {
        pendCount++;
        pendCod += amt;
      }
    }

    const totalCount = placed.length;
    const today = new Date().toISOString().slice(0, 10);
    return {
      from: today,
      to: today,
      total: { count: totalCount, cod_amount: totalCod },
      success_rate: totalCount > 0 ? Math.round((delCount / totalCount) * 100) : 0,
      cancel_rate: totalCount > 0 ? Math.round((cancelCount / totalCount) * 100) : 0,
      delivered: { count: delCount, cod_amount: delCod },
      partial: { count: 0, cod_amount: 0 },
      cancelled: { count: cancelCount, cod_amount: cancelCod },
      pending: { count: pendCount, cod_amount: pendCod },
      approval: { count: 0, cod_amount: 0 },
    };
  },

  async steadfastCreateReturnRequest(params: {
    consignment_id?: number;
    invoice?: string;
    tracking_code?: string;
    reason?: string;
  }): Promise<SteadFastReturnRequest> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const matched = snap.orders.find(
      (o) =>
        (params.consignment_id && o.consignment_id === params.consignment_id) ||
        (params.invoice && o.invoice === params.invoice) ||
        (params.tracking_code && o.tracking_code === params.tracking_code)
    );
    if (matched) {
      await localDb.upsertOrders([
        {
          ...matched,
          delivery_status: 'cancelled_return_proccessing',
          updatedAt: new Date().toISOString(),
        },
      ]);
    }
    return {
      id: Math.floor(10000 + Math.random() * 90000),
      consignment_id: params.consignment_id || matched?.consignment_id || 9014201,
      reason: params.reason || 'Test Mode return request',
      status: 'pending',
      created_at: new Date().toISOString(),
    };
  },

  async steadfastGetReturnRequests(): Promise<any> {
    return { data: [] };
  },

  async steadfastGetBalance(): Promise<{ current_balance: number }> {
    assertTestDbMode();
    const snap = await localDb.hydrateSnapshot();
    const deliveredCod = snap.orders
      .filter((o) => o.status === 'placed' && o.delivery_status === 'delivered')
      .reduce((sum, o) => sum + Number(o.cod_amount || 0), 0);
    return { current_balance: 12450 + deliveredCod };
  },

  async steadfastGetPayments(): Promise<SteadFastPayment[]> {
    const now = new Date();
    const d1 = new Date(now.getTime() - 2 * 86_400_000).toISOString();
    const d2 = new Date(now.getTime() - 6 * 86_400_000).toISOString();
    return [
      {
        payment_id: 'TEST-PAY-1042',
        amount: 8450,
        method: 'bKash (Test)',
        due_bills: 0,
        paid_bills: 6,
        charges: 420,
        total: 8030,
        status_label: 'Paid',
        created_at: d1,
        paid_at: d1,
      },
      {
        payment_id: 'TEST-PAY-1031',
        amount: 5200,
        method: 'Bank Transfer (Test)',
        due_bills: 0,
        paid_bills: 4,
        charges: 280,
        total: 4920,
        status_label: 'Paid',
        created_at: d2,
        paid_at: d2,
      },
    ];
  },

  async steadfastFraudCheck(phone: string): Promise<FraudCheckResult> {
    const clean = phone.replace(/\D/g, '') || '01700000000';
    const lastTwo = Number(clean.slice(-2)) || 0;
    if (lastTwo >= 90) {
      return {
        status: 200,
        phone: clean,
        delivery_ratio: 38,
        cancellation_ratio: 62,
        volume_band: 'medium',
        volume_range: '10-20',
        delivered_count: 5,
        cancelled_count: 8,
        total_reports: 1,
        fraud_categories: { fake_order: 1 },
        score: 38,
        level: 'high_risk',
        reasons: ['[Test Mode] Simulated high cancellation history'],
        scoring_disabled: false,
        doubtful_reports: true,
      };
    }
    if (lastTwo >= 70) {
      return {
        status: 200,
        phone: clean,
        delivery_ratio: 68,
        cancellation_ratio: 32,
        volume_band: 'medium',
        volume_range: '10-20',
        delivered_count: 11,
        cancelled_count: 5,
        total_reports: 0,
        fraud_categories: {},
        score: 68,
        level: 'moderate',
        reasons: [],
        scoring_disabled: false,
        doubtful_reports: false,
      };
    }
    return {
      status: 200,
      phone: clean,
      delivery_ratio: 94,
      cancellation_ratio: 6,
      volume_band: 'high',
      volume_range: '20-50',
      delivered_count: 31,
      cancelled_count: 2,
      total_reports: 0,
      fraud_categories: {},
      score: 94,
      level: 'trusted',
      reasons: [],
      scoring_disabled: false,
      doubtful_reports: false,
    };
  },
};
