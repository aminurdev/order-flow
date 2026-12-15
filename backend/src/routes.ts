import type { IncomingMessage, ServerResponse } from 'node:http';
import zlib from 'node:zlib';
import {
  createSessionToken,
  generateInvoiceId,
  getBearerTokenFromHeaders,
  hashPasswordAsync,
  verifyPasswordAsync,
  verifySessionToken,
} from './auth';
import {
  dbStore,
  generateId,
  sanitizeClientId,
  sanitizeSettings,
  sanitizeUser,
} from './db';
import {
  normalizeBdPhone,
  orderToSteadFastPayload,
  steadfastApi,
  SteadFastApiError,
  SteadFastCredentials,
  validateOrderForSteadFast,
} from './steadfast';
import type {
  AppSettings,
  LineFieldKey,
  Order,
  OrderProductItem,
  OrderSource,
  Product,
  RequiredOrderFieldKey,
  SteadFastDeliveryStatus,
  StoredUser,
  User,
  UserRole,
} from './types';

const VALID_LINE_FIELDS: LineFieldKey[] = [
  'recipient_name',
  'recipient_phone',
  'recipient_address',
  'cod_amount',
  'product_or_note',
];

const VALID_REQUIRED_FIELDS: RequiredOrderFieldKey[] = [
  'recipient_name',
  'recipient_phone',
  'recipient_address',
  'cod_amount',
  'product',
  'note',
];

function setCorsHeaders(res: ServerResponse): void {
  const origin = process.env.CORS_ORIGIN?.trim() || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  data: unknown,
  status = 200
): void {
  setCorsHeaders(res);
  const raw = JSON.stringify(data);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');

  if (raw.length > 1024 && acceptEncoding.includes('gzip')) {
    zlib.gzip(Buffer.from(raw, 'utf8'), (err, compressed) => {
      if (err) {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(raw);
        return;
      }
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.end(compressed);
    });
    return;
  }

  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(raw);
}

function sendError(
  req: IncomingMessage,
  res: ServerResponse,
  message: string,
  status = 400
): void {
  sendJson(req, res, { success: false, error: message }, status);
}

async function readJsonBody(req: IncomingMessage): Promise<any> {
  // Vercel's Node runtime may pre-parse req.body
  const preParsed = (req as any).body;
  if (preParsed !== undefined) {
    if (typeof preParsed === 'string') {
      return preParsed ? JSON.parse(preParsed) : {};
    }
    return preParsed ?? {};
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const MAX_BYTES = 5 * 1024 * 1024; // 5MB

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });

    req.on('error', reject);
  });
}

async function authenticate(
  req: IncomingMessage,
  res: ServerResponse
): Promise<User | null> {
  const token = getBearerTokenFromHeaders(req.headers);
  const payload = verifySessionToken(token);
  if (!payload) {
    sendError(req, res, 'Authentication required. Please sign in.', 401);
    return null;
  }
  const stored = await dbStore.findUserById(payload.sub);
  if (!stored || !stored.active) {
    sendError(req, res, 'Account is inactive or no longer exists.', 401);
    return null;
  }
  return sanitizeUser(stored);
}

async function requireAdmin(
  req: IncomingMessage,
  res: ServerResponse
): Promise<User | null> {
  const user = await authenticate(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    sendError(req, res, 'Admin permission required for this action.', 403);
    return null;
  }
  return user;
}

function sanitizeProducts(items: unknown): OrderProductItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((p: any) => ({
      productId: String(p?.productId || ''),
      name: String(p?.name || '').trim(),
      price: Math.max(0, Number(p?.price ?? 0) || 0),
      quantity: Math.max(1, Number(p?.quantity ?? 1) || 1),
    }))
    .filter((p) => p.name.length > 0);
}

async function getSteadFastConfig(): Promise<{
  baseUrl: string;
  creds: SteadFastCredentials | null;
}> {
  const settings = await dbStore.getSettings();
  const apiKey =
    settings.steadfastApiKey?.trim() || process.env.STEADFAST_API_KEY?.trim() || '';
  const secretKey =
    settings.steadfastSecretKey?.trim() || process.env.STEADFAST_SECRET_KEY?.trim() || '';
  const baseUrl =
    settings.steadfastBaseUrl?.trim() ||
    process.env.STEADFAST_BASE_URL?.trim() ||
    'https://portal.packzy.com/api/v1';

  return {
    baseUrl,
    creds: apiKey && secretKey ? { apiKey, secretKey, baseUrl } : null,
  };
}

function formatBulkError(rawError: unknown, fallbackMessage?: string): string {
  if (fallbackMessage) return fallbackMessage;
  if (Array.isArray(rawError)) return rawError.join(' ');
  if (typeof rawError === 'string' && rawError.trim()) {
    try {
      const parsed = JSON.parse(rawError);
      if (Array.isArray(parsed)) return parsed.join(', ');
    } catch {
      return rawError;
    }
    return rawError;
  }
  return 'SteadFast rejected this order item.';
}

async function handleHealth(req: IncomingMessage, res: ServerResponse) {
  const health = await dbStore.getHealth();
  return sendJson(req, res, { success: true, data: health });
}

async function handleAuth(req: IncomingMessage, res: ServerResponse) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const user = await authenticate(req, res);
    if (!user) return;

    const settings = await dbStore.getSettings();
    return sendJson(req, res, {
      success: true,
      user,
      settings: sanitizeSettings(settings, user.role === 'admin'),
      health: dbStore.getQuickHealth(),
    });
  }

  if (method === 'POST') {
    const body = await readJsonBody(req);
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!email || !password) {
      return sendError(req, res, 'Email and password are required.', 400);
    }

    let stored = await dbStore.findUserByEmail(email);
    if (!stored) {
      const hasAdmin = await dbStore.ensureAdminSeededIfNeeded();
      if (!hasAdmin) {
        return sendError(
          req,
          res,
          'No admin account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD on the backend server.',
          503
        );
      }
      stored = await dbStore.findUserByEmail(email);
      if (!stored) {
        return sendError(req, res, 'Invalid email or password.', 401);
      }
    }

    if (!stored.active) {
      return sendError(req, res, 'Your account has been disabled by Admin.', 403);
    }

    const valid = await verifyPasswordAsync(password, stored.passwordHash);
    if (!valid) {
      return sendError(req, res, 'Invalid email or password.', 401);
    }

    const user = sanitizeUser(stored);
    const token = createSessionToken(user);
    const isAdmin = user.role === 'admin';

    // Single round-trip bootstrap: return settings + orders + products (+ users for admin)
    const [settings, orders, products, users] = await Promise.all([
      dbStore.getSettings(),
      dbStore.listOrders(),
      dbStore.listProducts(),
      isAdmin ? dbStore.listUsers() : Promise.resolve<User[]>([]),
    ]);

    return sendJson(req, res, {
      success: true,
      token,
      user,
      settings: sanitizeSettings(settings, isAdmin),
      health: dbStore.getQuickHealth(),
      orders,
      products,
      users: isAdmin ? users : undefined,
      syncedAt: new Date().toISOString(),
    });
  }

  return sendError(req, res, 'Method not allowed.', 405);
}

async function handleSync(req: IncomingMessage, res: ServerResponse) {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    return sendError(req, res, 'Method not allowed.', 405);
  }

  const user = await authenticate(req, res);
  if (!user) return;

  const isAdmin = user.role === 'admin';
  const [settings, orders, products, users] = await Promise.all([
    dbStore.getSettings(),
    dbStore.listOrders(),
    dbStore.listProducts(),
    isAdmin ? dbStore.listUsers() : Promise.resolve<User[]>([]),
  ]);

  return sendJson(req, res, {
    success: true,
    user,
    settings: sanitizeSettings(settings, isAdmin),
    health: dbStore.getQuickHealth(),
    orders,
    products,
    users: isAdmin ? users : undefined,
    syncedAt: new Date().toISOString(),
  });
}

async function handleOrders(req: IncomingMessage, res: ServerResponse, url: URL) {
  const user = await authenticate(req, res);
  if (!user) return;

  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const id = url.searchParams.get('id');
    if (id) {
      const order = await dbStore.findOrderById(id);
      if (!order) return sendError(req, res, 'Order not found.', 404);
      return sendJson(req, res, { success: true, data: order });
    }

    const status = url.searchParams.get('status') || 'all';
    const search = url.searchParams.get('search') || '';
    const mine = url.searchParams.get('mine') === 'true';

    const orders = await dbStore.listOrders({
      status,
      search,
      createdBy: mine ? user._id : undefined,
    });
    return sendJson(req, res, { success: true, data: orders });
  }

  if (method === 'POST') {
    const body = await readJsonBody(req);
    const rawList = Array.isArray(body?.orders) ? body.orders : [body];
    if (rawList.length === 0) {
      return sendError(req, res, 'At least one order is required.', 400);
    }

    const settings = await dbStore.getSettings();
    const now = new Date().toISOString();
    const toCreate: Order[] = [];

    for (const item of rawList) {
      const recipient_name = String(item?.recipient_name || '').trim();
      const recipient_phone = normalizeBdPhone(String(item?.recipient_phone || ''));
      const recipient_address = String(item?.recipient_address || '').trim();
      const cod_amount = Number(item?.cod_amount ?? 0);

      if (!recipient_name) {
        return sendError(req, res, 'Recipient name is required.', 400);
      }
      if (!/^01\d{9}$/.test(recipient_phone)) {
        return sendError(
          req,
          res,
          `Recipient phone must be 11 digits starting with 01 (got "${item?.recipient_phone || ''}").`,
          400
        );
      }
      if (!recipient_address) {
        return sendError(req, res, 'Recipient address is required.', 400);
      }
      if (Number.isNaN(cod_amount) || cod_amount < 0 || cod_amount > 1_000_000) {
        return sendError(req, res, 'COD amount must be between 0 and 1,000,000 BDT.', 400);
      }

      const id = sanitizeClientId(item?._id);

      let invoice = String(item?.invoice || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '');
      if (!invoice) {
        invoice = generateInvoiceId(settings.invoicePrefix || 'ORD');
      }

      const existing = await dbStore.findOrderByInvoice(invoice);
      if (
        (existing && existing._id !== id) ||
        toCreate.some((o) => o.invoice === invoice)
      ) {
        invoice = `${invoice}-${Math.floor(10 + Math.random() * 89)}`;
      }

      const source: OrderSource =
        item?.source === 'call' || item?.source === 'message' ? item.source : 'other';

      const altPhone = item?.alternative_phone
        ? normalizeBdPhone(String(item.alternative_phone))
        : '';

      const defaultWeight =
        Number.isFinite(Number(settings.defaultOrderWeight)) &&
        Number(settings.defaultOrderWeight) > 0
          ? Number(settings.defaultOrderWeight)
          : 0.5;
      const rawWeight = item?.weight !== undefined ? Number(item.weight) : defaultWeight;
      const resolvedWeight =
        Number.isFinite(rawWeight) && rawWeight > 0
          ? Math.round(rawWeight * 1000) / 1000
          : defaultWeight;

      toCreate.push({
        _id: id,
        invoice,
        recipient_name: recipient_name.slice(0, 100),
        recipient_phone,
        alternative_phone: /^01\d{9}$/.test(altPhone) ? altPhone : undefined,
        recipient_email: item?.recipient_email
          ? String(item.recipient_email).trim()
          : undefined,
        recipient_address: recipient_address.slice(0, 490),
        cod_amount,
        weight: resolvedWeight,
        delivery_type: item?.delivery_type === 1 ? 1 : 0,
        exchange: Boolean(item?.exchange),
        products: sanitizeProducts(item?.products),
        manualProductText: String(item?.manualProductText || '').trim(),
        note: String(item?.note || '').trim().slice(0, 480),
        rawInput: item?.rawInput ? String(item.rawInput) : undefined,
        source,
        status: 'pending',
        consignment_id: null,
        tracking_code: null,
        tracking_link: null,
        delivery_status: null,
        service_alert: null,
        placedAt: null,
        placedBy: null,
        placedByName: null,
        createdBy: user._id,
        createdByName: user.name,
        createdAt: item?.createdAt ? String(item.createdAt) : now,
        updatedAt: now,
      });
    }

    const created = await dbStore.createOrders(toCreate);
    return sendJson(
      req,
      res,
      {
        success: true,
        data: created.length === 1 && !Array.isArray(body?.orders) ? created[0] : created,
        count: created.length,
      },
      201
    );
  }

  if (method === 'PATCH') {
    const body = await readJsonBody(req);
    const id = String(body?.id || '').trim();
    if (!id) return sendError(req, res, 'Order id is required.', 400);

    const existing = await dbStore.findOrderById(id);
    if (!existing) return sendError(req, res, 'Order not found.', 404);

    if (existing.status === 'placed' && user.role !== 'admin') {
      return sendError(
        req,
        res,
        'This order has already been submitted to SteadFast by Admin and cannot be edited by staff.',
        403
      );
    }
    if (user.role !== 'admin' && existing.createdBy !== user._id) {
      return sendError(
        req,
        res,
        'You can only edit orders that were added by you.',
        403
      );
    }

    const patch: Partial<Order> = { updatedAt: new Date().toISOString() };

    if (typeof body.recipient_name === 'string') {
      const name = body.recipient_name.trim();
      if (!name) return sendError(req, res, 'Recipient name cannot be empty.', 400);
      patch.recipient_name = name.slice(0, 100);
    }
    if (typeof body.recipient_phone === 'string') {
      const phone = normalizeBdPhone(body.recipient_phone);
      if (!/^01\d{9}$/.test(phone)) {
        return sendError(req, res, 'Recipient phone must be 11 digits starting with 01.', 400);
      }
      patch.recipient_phone = phone;
    }
    if (typeof body.alternative_phone === 'string') {
      const alt = normalizeBdPhone(body.alternative_phone);
      patch.alternative_phone = /^01\d{9}$/.test(alt) ? alt : '';
    }
    if (typeof body.recipient_email === 'string') {
      patch.recipient_email = body.recipient_email.trim();
    }
    if (body.delivery_type === 0 || body.delivery_type === 1) {
      patch.delivery_type = body.delivery_type;
    }
    if (typeof body.exchange === 'boolean') {
      patch.exchange = body.exchange;
    }
    if (typeof body.recipient_address === 'string') {
      const address = body.recipient_address.trim();
      if (!address) return sendError(req, res, 'Recipient address cannot be empty.', 400);
      patch.recipient_address = address.slice(0, 490);
    }
    if (body.cod_amount !== undefined) {
      const cod = Number(body.cod_amount);
      if (Number.isNaN(cod) || cod < 0 || cod > 1_000_000) {
        return sendError(req, res, 'COD amount must be between 0 and 1,000,000 BDT.', 400);
      }
      patch.cod_amount = cod;
    }
    if (body.weight !== undefined) {
      const weight = Number(body.weight);
      if (Number.isNaN(weight) || weight <= 0 || weight > 1000) {
        return sendError(req, res, 'Weight must be between 0.01 and 1000 kg.', 400);
      }
      patch.weight = Math.round(weight * 1000) / 1000;
    }
    if (typeof body.invoice === 'string' && body.invoice.trim()) {
      const cleaned = body.invoice.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (cleaned && cleaned !== existing.invoice) {
        const dup = await dbStore.findOrderByInvoice(cleaned);
        if (dup && dup._id !== existing._id) {
          return sendError(req, res, 'Invoice ID is already used by another order.', 409);
        }
        patch.invoice = cleaned;
      }
    }
    if (Array.isArray(body.products)) {
      patch.products = sanitizeProducts(body.products);
    }
    if (typeof body.manualProductText === 'string') {
      patch.manualProductText = body.manualProductText.trim();
    }
    if (typeof body.note === 'string') {
      patch.note = body.note.trim().slice(0, 480);
    }
    if (body.source === 'call' || body.source === 'message' || body.source === 'other') {
      patch.source = body.source;
    }

    const updated = await dbStore.updateOrder(id, patch);
    return sendJson(req, res, { success: true, data: updated });
  }

  if (method === 'DELETE') {
    const id = url.searchParams.get('id') || '';
    if (!id) return sendError(req, res, 'Order id is required.', 400);

    const existing = await dbStore.findOrderById(id);
    if (!existing) {
      // Idempotent delete for offline sync replay
      return sendJson(req, res, { success: true });
    }

    if (existing.status === 'placed') {
      return sendError(
        req,
        res,
        'Submitted orders cannot be deleted.',
        403
      );
    }
    if (user.role !== 'admin' && existing.createdBy !== user._id) {
      return sendError(
        req,
        res,
        'You can only delete orders that were added by you.',
        403
      );
    }

    await dbStore.deleteOrder(id);
    return sendJson(req, res, { success: true });
  }

  return sendError(req, res, 'Method not allowed.', 405);
}

async function handleProducts(req: IncomingMessage, res: ServerResponse, url: URL) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const user = await authenticate(req, res);
    if (!user) return;
    const onlyActive = url.searchParams.get('activeOnly') === 'true';
    const products = await dbStore.listProducts(onlyActive);
    return sendJson(req, res, { success: true, data: products });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (method === 'POST') {
    const body = await readJsonBody(req);
    const name = String(body?.name || '').trim();
    const sku = String(body?.sku || '').trim();
    const price = Number(body?.price ?? 0);
    const category = String(body?.category || 'General').trim() || 'General';

    if (!name) return sendError(req, res, 'Product name is required.', 400);
    if (Number.isNaN(price) || price < 0) {
      return sendError(req, res, 'Price must be 0 or greater.', 400);
    }

    const now = new Date().toISOString();
    const product: Product = {
      _id: sanitizeClientId(body?._id),
      name,
      sku: sku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      price,
      category,
      active: body?.active !== false,
      createdAt: body?.createdAt ? String(body.createdAt) : now,
      updatedAt: now,
    };

    const created = await dbStore.createProduct(product);
    return sendJson(req, res, { success: true, data: created }, 201);
  }

  if (method === 'PATCH') {
    const body = await readJsonBody(req);
    const id = String(body?.id || '').trim();
    if (!id) return sendError(req, res, 'Product id is required.', 400);

    const patch: Partial<Product> = { updatedAt: new Date().toISOString() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.sku === 'string') patch.sku = body.sku.trim();
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (Number.isNaN(price) || price < 0) {
        return sendError(req, res, 'Price must be 0 or greater.', 400);
      }
      patch.price = price;
    }
    if (typeof body.category === 'string') patch.category = body.category.trim() || 'General';
    if (typeof body.active === 'boolean') patch.active = body.active;

    const updated = await dbStore.updateProduct(id, patch);
    if (!updated) return sendError(req, res, 'Product not found.', 404);
    return sendJson(req, res, { success: true, data: updated });
  }

  if (method === 'DELETE') {
    const id = url.searchParams.get('id') || '';
    if (!id) return sendError(req, res, 'Product id is required.', 400);

    await dbStore.deleteProduct(id);
    return sendJson(req, res, { success: true });
  }

  return sendError(req, res, 'Method not allowed.', 405);
}

async function handleSettings(req: IncomingMessage, res: ServerResponse) {
  const user = await authenticate(req, res);
  if (!user) return;

  const method = (req.method || 'GET').toUpperCase();
  const isAdmin = user.role === 'admin';

  if (method === 'GET') {
    const settings = await dbStore.getSettings();
    return sendJson(req, res, {
      success: true,
      data: sanitizeSettings(settings, isAdmin),
    });
  }

  if (method === 'PATCH') {
    const body = await readJsonBody(req);
    const patch: Partial<AppSettings> = {};

    if (body.defaultOrderInputMode === 'textarea' || body.defaultOrderInputMode === 'form') {
      patch.defaultOrderInputMode = body.defaultOrderInputMode;
    }
    if (
      body.productInputMode === 'both' ||
      body.productInputMode === 'select' ||
      body.productInputMode === 'text'
    ) {
      patch.productInputMode = body.productInputMode;
    }
    if (Array.isArray(body.lineByLineOrder)) {
      const filtered = body.lineByLineOrder.filter((f: any) =>
        VALID_LINE_FIELDS.includes(f)
      ) as LineFieldKey[];
      if (filtered.length >= 4) {
        patch.lineByLineOrder = filtered;
      }
    }
    if (Array.isArray(body.requiredOrderFields)) {
      const filtered = Array.from(
        new Set(
          body.requiredOrderFields.filter((f: any) =>
            VALID_REQUIRED_FIELDS.includes(f)
          ) as RequiredOrderFieldKey[]
        )
      );
      if (filtered.length > 0) {
        patch.requiredOrderFields = filtered;
      }
    }
    if (typeof body.autoCalculateCodFromProducts === 'boolean') {
      patch.autoCalculateCodFromProducts = body.autoCalculateCodFromProducts;
    }
    if (body.defaultOrderWeight !== undefined) {
      const weight = Number(body.defaultOrderWeight);
      if (!Number.isNaN(weight) && weight > 0 && weight <= 1000) {
        patch.defaultOrderWeight = Math.round(weight * 1000) / 1000;
      }
    }

    if (isAdmin) {
      if (body.defaultDeliveryCharge !== undefined) {
        const charge = Number(body.defaultDeliveryCharge);
        if (!Number.isNaN(charge) && charge >= 0) {
          patch.defaultDeliveryCharge = charge;
        }
      }
      if (typeof body.invoicePrefix === 'string' && body.invoicePrefix.trim()) {
        patch.invoicePrefix = body.invoicePrefix
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 12);
      }
      if (typeof body.steadfastBaseUrl === 'string' && body.steadfastBaseUrl.trim()) {
        patch.steadfastBaseUrl = body.steadfastBaseUrl.trim();
      }
      if (typeof body.steadfastApiKey === 'string') {
        patch.steadfastApiKey = body.steadfastApiKey.trim();
      }
      if (typeof body.steadfastSecretKey === 'string') {
        patch.steadfastSecretKey = body.steadfastSecretKey.trim();
      }
    }

    const updated = await dbStore.updateSettings(patch);
    return sendJson(req, res, {
      success: true,
      data: sanitizeSettings(updated, isAdmin),
    });
  }

  return sendError(req, res, 'Method not allowed.', 405);
}

async function handleUsers(req: IncomingMessage, res: ServerResponse, url: URL) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const users = await dbStore.listUsers();
    return sendJson(req, res, { success: true, data: users });
  }

  if (method === 'POST') {
    const body = await readJsonBody(req);
    const name = String(body?.name || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const password = String(body?.password || '');
    const role: UserRole = body?.role === 'admin' ? 'admin' : 'user';

    if (!name || !email || !password) {
      return sendError(req, res, 'Name, email, and password are required.', 400);
    }
    if (password.length < 4) {
      return sendError(req, res, 'Password must be at least 4 characters.', 400);
    }

    const existing = await dbStore.findUserByEmail(email);
    if (existing) {
      return sendError(req, res, 'A user with this email already exists.', 409);
    }

    const newUser: StoredUser = {
      _id: generateId(),
      name,
      email,
      phone,
      role,
      active: true,
      passwordHash: await hashPasswordAsync(password),
      createdAt: new Date().toISOString(),
      createdBy: admin._id,
    };

    const created = await dbStore.createUser(newUser);
    return sendJson(req, res, { success: true, data: created }, 201);
  }

  if (method === 'PATCH') {
    const body = await readJsonBody(req);
    const id = String(body?.id || '').trim();
    if (!id) return sendError(req, res, 'User id is required.', 400);

    const patch: Partial<StoredUser> = {};
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.phone === 'string') patch.phone = body.phone.trim();
    if (body.role === 'admin' || body.role === 'user') {
      if (id === admin._id && body.role !== 'admin') {
        return sendError(req, res, 'You cannot remove your own admin role.', 400);
      }
      patch.role = body.role;
    }
    if (typeof body.active === 'boolean') {
      if (id === admin._id && !body.active) {
        return sendError(req, res, 'You cannot deactivate your own account.', 400);
      }
      patch.active = body.active;
    }
    if (typeof body.password === 'string' && body.password.trim()) {
      if (body.password.trim().length < 4) {
        return sendError(req, res, 'New password must be at least 4 characters.', 400);
      }
      patch.passwordHash = await hashPasswordAsync(body.password.trim());
    }

    const updated = await dbStore.updateUser(id, patch);
    if (!updated) return sendError(req, res, 'User not found.', 404);
    return sendJson(req, res, { success: true, data: updated });
  }

  if (method === 'DELETE') {
    const id = url.searchParams.get('id') || '';
    if (!id) return sendError(req, res, 'User id is required.', 400);
    if (id === admin._id) {
      return sendError(req, res, 'You cannot delete your own active account.', 400);
    }

    await dbStore.deleteUser(id);
    return sendJson(req, res, { success: true });
  }

  return sendError(req, res, 'Method not allowed.', 405);
}

async function handleSteadFast(req: IncomingMessage, res: ServerResponse) {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    return sendError(req, res, 'Method not allowed.', 405);
  }

  const user = await authenticate(req, res);
  if (!user) return;

  try {
    const body = await readJsonBody(req);
    const action = String(body?.action || '');
    const { baseUrl, creds } = await getSteadFastConfig();

    if (action === 'ping') {
      const data = await steadfastApi.ping(baseUrl);
      return sendJson(req, res, { success: true, data });
    }

    if (!creds) {
      return sendError(
        req,
        res,
        'SteadFast Api-Key and Secret-Key are not configured. Admin can add them in Profile → SteadFast API.',
        400
      );
    }

    if (action === 'place_order') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can place orders to SteadFast Courier.', 403);
      }
      const orderId = String(body?.orderId || '').trim();
      if (!orderId) return sendError(req, res, 'orderId is required.', 400);

      const order = await dbStore.findOrderById(orderId);
      if (!order) return sendError(req, res, 'Order not found.', 404);
      if (order.status === 'placed' && order.consignment_id) {
        return sendError(
          req,
          res,
          `Order is already placed (Consignment #${order.consignment_id}).`,
          400
        );
      }

      const validationErr = validateOrderForSteadFast(order);
      if (validationErr) return sendError(req, res, validationErr, 400);

      const sfSettings = await dbStore.getSettings();
      const defaultWeight =
        Number.isFinite(Number(sfSettings.defaultOrderWeight)) &&
        Number(sfSettings.defaultOrderWeight) > 0
          ? Number(sfSettings.defaultOrderWeight)
          : 0.5;
      const payload = orderToSteadFastPayload(order, defaultWeight);
      const result = await steadfastApi.createOrder(creds, payload);
      const consignment = result.consignment;
      if (!consignment) {
        return sendError(
          req,
          res,
          result.message || 'SteadFast did not return consignment data.',
          502
        );
      }

      const now = new Date().toISOString();
      const updated = await dbStore.updateOrder(order._id, {
        status: 'placed',
        weight: payload.weight,
        consignment_id: consignment.consignment_id,
        tracking_code: consignment.tracking_code,
        tracking_link: consignment.tracking_link || null,
        delivery_status: (consignment.status || 'in_review') as SteadFastDeliveryStatus,
        service_alert: result.service_alert || null,
        placedAt: now,
        placedBy: user._id,
        placedByName: user.name,
        updatedAt: now,
      });

      return sendJson(req, res, {
        success: true,
        message: result.message || 'Consignment has been created successfully.',
        data: updated,
        consignment,
        service_alert: result.service_alert || null,
      });
    }

    if (action === 'bulk_place') {
      if (user.role !== 'admin') {
        return sendError(
          req,
          res,
          'Only Admin can bulk-place orders to SteadFast Courier.',
          403
        );
      }
      const orderIds: string[] = Array.isArray(body?.orderIds) ? body.orderIds : [];
      if (orderIds.length === 0) {
        return sendError(req, res, 'Select at least one pending order to place.', 400);
      }
      if (orderIds.length > 500) {
        return sendError(
          req,
          res,
          'Maximum 500 orders can be placed in a single bulk batch.',
          400
        );
      }

      const orders = await dbStore.findOrdersByIds(orderIds);
      const pendingOrders = orders.filter((o) => o.status !== 'placed');
      if (pendingOrders.length === 0) {
        return sendError(req, res, 'All selected orders have already been placed.', 400);
      }

      const invalidErrors: { invoice: string; error: string }[] = [];
      const validOrders = pendingOrders.filter((o) => {
        const err = validateOrderForSteadFast(o);
        if (err) {
          invalidErrors.push({ invoice: o.invoice, error: err });
          return false;
        }
        return true;
      });

      if (validOrders.length === 0) {
        return sendError(
          req,
          res,
          `No valid orders to send: ${invalidErrors.map((e) => `${e.invoice}: ${e.error}`).join('; ')}`,
          400
        );
      }

      const sfSettings = await dbStore.getSettings();
      const defaultWeight =
        Number.isFinite(Number(sfSettings.defaultOrderWeight)) &&
        Number(sfSettings.defaultOrderWeight) > 0
          ? Number(sfSettings.defaultOrderWeight)
          : 0.5;
      const payloads = validOrders.map((o) => orderToSteadFastPayload(o, defaultWeight));
      const result = await steadfastApi.bulkCreateOrdersExtended(creds, payloads);
      const rows = Array.isArray(result.data) ? result.data : [];

      const byInvoice = new Map(validOrders.map((o) => [o.invoice, o]));
      const now = new Date().toISOString();
      let placedCount = 0;
      let failedCount = invalidErrors.length;
      const updatedOrders: Order[] = [];
      const details: {
        invoice: string;
        status: 'success' | 'error';
        consignment_id?: number | null;
        tracking_code?: string | null;
        tracking_link?: string | null;
        error?: string;
      }[] = invalidErrors.map((e) => ({
        invoice: e.invoice,
        status: 'error',
        error: e.error,
      }));

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const cleanStatus = String(row.status || '').trim().toLowerCase();
        const matched =
          byInvoice.get(String(row.invoice || '').trim()) || validOrders[i];
        const cleanTracking =
          row.tracking_code && String(row.tracking_code).trim().toLowerCase() !== 'null'
            ? String(row.tracking_code).trim()
            : null;

        if (cleanStatus === 'success' && row.consignment_id && matched) {
          const upd = await dbStore.updateOrder(matched._id, {
            status: 'placed',
            weight: Number(matched.weight ?? defaultWeight),
            consignment_id: Number(row.consignment_id),
            tracking_code: cleanTracking,
            tracking_link: row.tracking_link || null,
            delivery_status: 'in_review',
            placedAt: now,
            placedBy: user._id,
            placedByName: user.name,
            updatedAt: now,
          });
          if (upd) updatedOrders.push(upd);
          placedCount++;
          details.push({
            invoice: matched.invoice,
            status: 'success',
            consignment_id: Number(row.consignment_id),
            tracking_code: cleanTracking,
            tracking_link: row.tracking_link || null,
          });
        } else {
          failedCount++;
          details.push({
            invoice: String(row.invoice || matched?.invoice || 'Unknown'),
            status: 'error',
            error: formatBulkError(row.error, row.error_message),
          });
        }
      }

      return sendJson(req, res, {
        success: true,
        message: `Placed ${placedCount} order(s) to SteadFast${failedCount > 0 ? `, ${failedCount} failed` : ''}.`,
        placedCount,
        failedCount,
        details,
        updatedOrders,
      });
    }

    if (action === 'check_status') {
      const type =
        body?.type === 'cid' ||
        body?.type === 'cid_with_return' ||
        body?.type === 'invoice' ||
        body?.type === 'trackingCode'
          ? body.type
          : 'cid_with_return';
      const value = String(body?.value || '').trim();
      const orderId = body?.orderId ? String(body.orderId).trim() : '';

      if (!value) {
        return sendError(
          req,
          res,
          'Provide a Consignment ID, Invoice ID, or Tracking Code.',
          400
        );
      }

      let result;
      if (type === 'cid_with_return' || type === 'cid') {
        result = await steadfastApi.getStatusWithReturnByCid(creds, value);
      } else if (type === 'invoice') {
        result = await steadfastApi.getStatusByInvoice(creds, value);
      } else {
        result = await steadfastApi.getStatusByTrackingCode(creds, value);
      }

      let updatedOrder = null;
      if (orderId && result.delivery_status) {
        updatedOrder = await dbStore.updateOrder(orderId, {
          delivery_status: result.delivery_status,
          updatedAt: new Date().toISOString(),
        });
      }

      return sendJson(req, res, {
        success: true,
        delivery_status: result.delivery_status,
        order: updatedOrder,
      });
    }

    if (action === 'trackings_by_invoice') {
      const invoice = String(body?.invoice || '').trim();
      if (!invoice) return sendError(req, res, 'Invoice ID is required.', 400);
      const trackRes = await steadfastApi.getTrackingsByInvoice(creds, invoice);
      return sendJson(req, res, { success: true, tracking: trackRes.tracking });
    }

    if (action === 'sync_all_statuses') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can bulk-sync delivery statuses.', 403);
      }
      const placedOrders = await dbStore.listOrders({ status: 'placed' });
      const activeOrders = placedOrders.filter(
        (o) =>
          o.consignment_id &&
          o.delivery_status !== 'delivered' &&
          o.delivery_status !== 'cancelled_return_received' &&
          o.delivery_status !== 'partial_delivered_return_received'
      );

      let synced = 0;
      const updatedOrders: Order[] = [];
      for (const order of activeOrders.slice(0, 30)) {
        try {
          const statusRes = await steadfastApi.getStatusWithReturnByCid(
            creds,
            String(order.consignment_id)
          );
          if (statusRes.delivery_status && statusRes.delivery_status !== order.delivery_status) {
            const upd = await dbStore.updateOrder(order._id, {
              delivery_status: statusRes.delivery_status,
              updatedAt: new Date().toISOString(),
            });
            if (upd) updatedOrders.push(upd);
          }
          synced++;
        } catch (err: any) {
          if (err instanceof SteadFastApiError && (err.status === 401 || err.status === 429)) {
            throw err;
          }
        }
      }

      return sendJson(req, res, {
        success: true,
        syncedCount: synced,
        updatedOrders,
        message: `Synced live status for ${synced} order(s).`,
      });
    }

    if (action === 'parcel_states') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view parcel state counts.', 403);
      }
      const statesRes = await steadfastApi.getParcelStates(creds);
      return sendJson(req, res, { success: true, states: statesRes.states });
    }

    if (action === 'parcels_by_state') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can list parcels by state.', 403);
      }
      const state = body?.state;
      if (
        !['in_review', 'delivery_processing', 'cod_processing', 'return_requests'].includes(
          state
        )
      ) {
        return sendError(req, res, 'Invalid parcel state.', 400);
      }
      const listRes = await steadfastApi.getParcelsByState(creds, state, {
        page: Number(body?.page || 1),
        per_page: Number(body?.per_page || 20),
        sort: body?.sort === 'asc' ? 'asc' : 'desc',
      });
      return sendJson(req, res, { success: true, data: listRes.data, meta: listRes.meta });
    }

    if (action === 'stats') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view SteadFast stats.', 403);
      }
      const statsRes = await steadfastApi.getStats(creds, {
        from: body?.from ? String(body.from) : undefined,
        to: body?.to ? String(body.to) : undefined,
      });
      return sendJson(req, res, { success: true, data: statsRes });
    }

    if (action === 'create_pickup_request') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can request rider pickup.', 403);
      }
      const pickupRes = await steadfastApi.createPickupRequest(creds, {
        address_id: Number(body?.address_id),
        police_station_id: Number(body?.police_station_id),
        address: String(body?.address || '').trim(),
        contact_number: String(body?.contact_number || '').trim(),
        note: body?.note ? String(body.note).trim() : undefined,
        estim_qty: body?.estim_qty ? Number(body.estim_qty) : undefined,
      });
      return sendJson(
        req,
        res,
        { success: true, message: pickupRes.message, data: pickupRes.data },
        201
      );
    }

    if (action === 'create_return_request') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can create return requests.', 403);
      }
      const retRes = await steadfastApi.createReturnRequest(creds, {
        consignment_id: body?.consignment_id ? Number(body.consignment_id) : undefined,
        invoice: body?.invoice ? String(body.invoice).trim() : undefined,
        tracking_code: body?.tracking_code ? String(body.tracking_code).trim() : undefined,
        reason: body?.reason ? String(body.reason).trim().slice(0, 500) : undefined,
      });
      return sendJson(req, res, { success: true, data: retRes }, 201);
    }

    if (action === 'get_return_requests') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view return requests.', 403);
      }
      const retRes = await steadfastApi.getReturnRequests(creds, Number(body?.page || 1));
      return sendJson(req, res, { success: true, data: retRes });
    }

    if (action === 'get_return_request') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view return requests.', 403);
      }
      const retRes = await steadfastApi.getReturnRequest(creds, body?.id);
      return sendJson(req, res, { success: true, data: retRes });
    }

    if (action === 'get_balance') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view SteadFast account balance.', 403);
      }
      const balRes = await steadfastApi.getBalance(creds);
      return sendJson(req, res, {
        success: true,
        current_balance: balRes.current_balance,
      });
    }

    if (action === 'get_payments') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view payouts.', 403);
      }
      const payRes = await steadfastApi.getPayments(creds, {
        sort: body?.sort === 'asc' ? 'asc' : 'desc',
        page: Number(body?.page || 1),
      });
      return sendJson(req, res, { success: true, payments: payRes.payments || [] });
    }

    if (action === 'get_payment_detail') {
      if (user.role !== 'admin') {
        return sendError(req, res, 'Only Admin can view payout details.', 403);
      }
      const payRes = await steadfastApi.getPaymentDetail(creds, body?.paymentId);
      return sendJson(req, res, { success: true, data: payRes });
    }

    if (action === 'police_stations') {
      const psRes = await steadfastApi.getPoliceStations(creds);
      return sendJson(req, res, { success: true, data: psRes });
    }

    if (action === 'fraud_check') {
      const phone = String(body?.phone || '').trim();
      if (!phone) return sendError(req, res, 'Phone number is required.', 400);
      const fraudRes = await steadfastApi.fraudCheckScore(creds, phone);
      return sendJson(req, res, { success: true, data: fraudRes });
    }

    return sendError(req, res, `Unknown SteadFast action: "${action}"`, 400);
  } catch (err: any) {
    if (err instanceof SteadFastApiError) {
      return sendJson(
        req,
        res,
        {
          success: false,
          error: err.message,
          code: err.code,
          retryable: err.retryable,
          errors: err.errors,
        },
        err.status >= 400 && err.status < 600 ? err.status : 500
      );
    }
    return sendError(req, res, err?.message || 'SteadFast API request failed.', 500);
  }
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  setCorsHeaders(res);

  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const host = req.headers.host || 'localhost';
    const url = new URL(req.url || '/', `http://${host}`);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/' || pathname === '/health' || pathname === '/api/health') {
      return await handleHealth(req, res);
    }
    if (pathname === '/api/auth') {
      return await handleAuth(req, res);
    }
    if (pathname === '/api/sync') {
      return await handleSync(req, res);
    }
    if (pathname === '/api/orders') {
      return await handleOrders(req, res, url);
    }
    if (pathname === '/api/products') {
      return await handleProducts(req, res, url);
    }
    if (pathname === '/api/settings') {
      return await handleSettings(req, res);
    }
    if (pathname === '/api/users') {
      return await handleUsers(req, res, url);
    }
    if (pathname === '/api/steadfast') {
      return await handleSteadFast(req, res);
    }

    return sendError(req, res, `Route not found: ${pathname}`, 404);
  } catch (err: any) {
    return sendError(req, res, err?.message || 'Internal server error.', 500);
  }
}
