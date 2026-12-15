import Constants from 'expo-constants';
import { Platform } from 'react-native';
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
import { testModeApi } from './test-mode-service';

let authToken: string | null = null;
let customApiUrl: string | null = null;
let apiTestMode = false;

export function setApiTestMode(enabled: boolean) {
  apiTestMode = enabled;
}

export function isApiTestMode(): boolean {
  return apiTestMode;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function setApiAuthToken(token: string | null) {
  authToken = token;
}

export function setCustomApiUrl(url: string | null) {
  customApiUrl = url ? url.trim().replace(/\/+$/, '') : null;
}

export function getCustomApiUrl(): string | null {
  return customApiUrl;
}

/**
 * Resolves the external Node.js serverless backend URL.
 * Priority:
 * 1. User-configured URL saved in-app
 * 2. Build-time EXPO_PUBLIC_API_URL (.env / EAS secrets)
 * 3. Dev-only fallback to local standalone backend on port 3001
 */
export function getApiBaseUrl(): string {
  if (customApiUrl) return customApiUrl;

  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl && !envUrl.includes('your-backend.vercel.app')) {
    return envUrl.replace(/\/+$/, '');
  }

  // Only infer local dev host in __DEV__; never fall back to unreachable 10.0.2.2 in release APKs
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    if (Platform.OS === 'web') {
      return 'http://localhost:3001';
    }

    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
      (Constants as any).manifest?.debuggerHost;

    if (hostUri) {
      const host = hostUri.split(':')[0];
      return `http://${host}:3001`;
    }

    if (Platform.OS === 'android') {
      return 'http://10.0.2.2:3001';
    }
    return 'http://localhost:3001';
  }

  return '';
}

async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const base = getApiBaseUrl();
  if (!base) {
    throw new ApiError(
      'Backend server URL is not configured. Tap "Server" on the login screen and enter your deployed Node.js API URL.',
      0,
      true
    );
  }

  const url = `${base}${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const timeoutMs = options.timeoutMs ?? 12_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError(
        `Server timed out after ${Math.round(timeoutMs / 1000)}s (${base}). Check your internet or Server URL.`,
        0,
        true
      );
    }
    throw new ApiError(
      `Cannot reach API server (${base}). Check your internet or Server URL.`,
      0,
      true
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(`Unexpected server response (HTTP ${res.status})`, res.status, false);
  }

  if (!res.ok || json.success === false) {
    throw new ApiError(
      json.error || json.message || `Request failed (HTTP ${res.status})`,
      res.status,
      false
    );
  }
  return json as T;
}

export interface SyncPayloadResponse {
  user: User;
  settings: AppSettings;
  health: DatabaseHealth;
  orders: Order[];
  products: Product[];
  users?: User[];
  syncedAt: string;
}

export interface LoginPayloadResponse extends SyncPayloadResponse {
  token: string;
}

export interface CreateOrderInput {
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
}

export interface UpdateOrderInput {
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
}

export interface CreateProductInput {
  _id?: string;
  name: string;
  sku: string;
  price: number;
  category: string;
  active?: boolean;
  createdAt?: string;
}

export interface UpdateProductInput {
  id: string;
  name?: string;
  sku?: string;
  price?: number;
  category?: string;
  active?: boolean;
}

export const api = {
  // Health
  async getHealth(): Promise<DatabaseHealth> {
    if (apiTestMode) return testModeApi.getHealth();
    const res = await apiRequest<{ data: DatabaseHealth }>('/api/health', {
      timeoutMs: 8000,
    });
    return res.data;
  },

  // Auth (single round-trip login + full initial cache hydration)
  async login(email: string, password: string): Promise<LoginPayloadResponse> {
    return apiRequest<LoginPayloadResponse>('/api/auth', {
      method: 'POST',
      body: { email, password },
      timeoutMs: 15_000,
    });
  },

  async getSession(): Promise<{
    user: User;
    settings: AppSettings;
    health: DatabaseHealth;
  }> {
    if (apiTestMode) {
      const snap = await testModeApi.syncAll();
      return { user: snap.user, settings: snap.settings, health: snap.health };
    }
    return apiRequest('/api/auth', { timeoutMs: 8000 });
  },

  // Single-request full workspace sync
  async syncAll(): Promise<SyncPayloadResponse> {
    if (apiTestMode) return testModeApi.syncAll();
    return apiRequest<SyncPayloadResponse>('/api/sync', { timeoutMs: 15_000 });
  },

  // Users (Admin)
  async listUsers(): Promise<User[]> {
    if (apiTestMode) return testModeApi.listUsers();
    const res = await apiRequest<{ data: User[] }>('/api/users');
    return res.data;
  },

  async createUser(payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
  }): Promise<User> {
    if (apiTestMode) return testModeApi.createUser(payload);
    const res = await apiRequest<{ data: User }>('/api/users', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async updateUser(payload: {
    id: string;
    name?: string;
    phone?: string;
    role?: UserRole;
    active?: boolean;
    password?: string;
  }): Promise<User> {
    if (apiTestMode) return testModeApi.updateUser(payload);
    const res = await apiRequest<{ data: User }>('/api/users', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteUser(id: string): Promise<void> {
    if (apiTestMode) return testModeApi.deleteUser(id);
    await apiRequest(`/api/users?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Products
  async listProducts(): Promise<Product[]> {
    if (apiTestMode) return testModeApi.listProducts();
    const res = await apiRequest<{ data: Product[] }>('/api/products');
    return res.data;
  },

  async createProduct(payload: CreateProductInput): Promise<Product> {
    if (apiTestMode) return testModeApi.createProduct(payload);
    const res = await apiRequest<{ data: Product }>('/api/products', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async updateProduct(payload: UpdateProductInput): Promise<Product> {
    if (apiTestMode) return testModeApi.updateProduct(payload);
    const res = await apiRequest<{ data: Product }>('/api/products', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteProduct(id: string): Promise<void> {
    if (apiTestMode) return testModeApi.deleteProduct(id);
    await apiRequest(`/api/products?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Orders
  async listOrders(params?: {
    status?: string;
    search?: string;
    mine?: boolean;
  }): Promise<Order[]> {
    if (apiTestMode) return testModeApi.listOrders(params);
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.mine) q.set('mine', 'true');
    const qs = q.toString();
    const res = await apiRequest<{ data: Order[] }>(`/api/orders${qs ? `?${qs}` : ''}`);
    return res.data;
  },

  async getOrder(id: string): Promise<Order> {
    if (apiTestMode) return testModeApi.getOrder(id);
    const res = await apiRequest<{ data: Order }>(
      `/api/orders?id=${encodeURIComponent(id)}`
    );
    return res.data;
  },

  async createOrders(orders: CreateOrderInput[]): Promise<{ data: Order[]; count: number }> {
    if (apiTestMode) return testModeApi.createOrders(orders);
    return apiRequest('/api/orders', {
      method: 'POST',
      body: { orders },
    });
  },

  async updateOrder(payload: UpdateOrderInput): Promise<Order> {
    if (apiTestMode) return testModeApi.updateOrder(payload);
    const res = await apiRequest<{ data: Order }>('/api/orders', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteOrder(id: string): Promise<void> {
    if (apiTestMode) return testModeApi.deleteOrder(id);
    await apiRequest(`/api/orders?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Settings
  async getSettings(): Promise<AppSettings> {
    if (apiTestMode) return testModeApi.getSettings();
    const res = await apiRequest<{ data: AppSettings }>('/api/settings');
    return res.data;
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    if (apiTestMode) return testModeApi.updateSettings(patch);
    const res = await apiRequest<{ data: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: patch,
    });
    return res.data;
  },

  // SteadFast Courier Limited API V1
  async steadfastPing(): Promise<SteadFastPingResponse> {
    if (apiTestMode) return testModeApi.steadfastPing();
    const res = await apiRequest<{ data: SteadFastPingResponse }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'ping' },
      timeoutMs: 10_000,
    });
    return res.data;
  },

  async steadfastPlaceOrder(orderId: string): Promise<{
    message: string;
    data: Order;
  }> {
    if (apiTestMode) return testModeApi.steadfastPlaceOrder(orderId);
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'place_order', orderId },
      timeoutMs: 20_000,
    });
  },

  async steadfastBulkPlace(orderIds: string[]): Promise<{
    message: string;
    placedCount: number;
    failedCount: number;
    updatedOrders?: Order[];
    details: {
      invoice: string;
      status: 'success' | 'error';
      consignment_id?: number | null;
      tracking_code?: string | null;
      tracking_link?: string | null;
      error?: string;
    }[];
  }> {
    if (apiTestMode) return testModeApi.steadfastBulkPlace(orderIds);
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'bulk_place', orderIds },
      timeoutMs: 30_000,
    });
  },

  async steadfastCheckStatus(params: {
    type: 'cid' | 'cid_with_return' | 'invoice' | 'trackingCode';
    value: string;
    orderId?: string;
  }): Promise<{
    delivery_status: SteadFastDeliveryStatus;
    order: Order | null;
  }> {
    if (apiTestMode) return testModeApi.steadfastCheckStatus(params);
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'check_status', ...params },
      timeoutMs: 15_000,
    });
  },

  async steadfastGetTrackings(invoice: string): Promise<SteadFastTrackingEvent[]> {
    if (apiTestMode) return testModeApi.steadfastGetTrackings(invoice);
    const res = await apiRequest<{ tracking: SteadFastTrackingEvent[] }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'trackings_by_invoice', invoice },
      timeoutMs: 15_000,
    });
    return res.tracking;
  },

  async steadfastSyncAllStatuses(): Promise<{
    syncedCount: number;
    updatedOrders?: Order[];
    message: string;
  }> {
    if (apiTestMode) return testModeApi.steadfastSyncAllStatuses();
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'sync_all_statuses' },
      timeoutMs: 30_000,
    });
  },

  async steadfastGetParcelStates(): Promise<SteadFastParcelStates> {
    if (apiTestMode) return testModeApi.steadfastGetParcelStates();
    const res = await apiRequest<{ states: SteadFastParcelStates }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'parcel_states' },
      timeoutMs: 15_000,
    });
    return res.states;
  },

  async steadfastGetStats(opts?: { from?: string; to?: string }): Promise<SteadFastStats> {
    if (apiTestMode) return testModeApi.steadfastGetStats();
    const res = await apiRequest<{ data: SteadFastStats }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'stats', ...opts },
      timeoutMs: 15_000,
    });
    return res.data;
  },

  async steadfastCreateReturnRequest(params: {
    consignment_id?: number;
    invoice?: string;
    tracking_code?: string;
    reason?: string;
  }): Promise<SteadFastReturnRequest> {
    if (apiTestMode) return testModeApi.steadfastCreateReturnRequest(params);
    const res = await apiRequest<{ data: SteadFastReturnRequest }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'create_return_request', ...params },
      timeoutMs: 15_000,
    });
    return res.data;
  },

  async steadfastGetReturnRequests(page = 1): Promise<any> {
    if (apiTestMode) return testModeApi.steadfastGetReturnRequests();
    const res = await apiRequest<{ data: any }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_return_requests', page },
      timeoutMs: 15_000,
    });
    return res.data;
  },

  async steadfastGetBalance(): Promise<{ current_balance: number }> {
    if (apiTestMode) return testModeApi.steadfastGetBalance();
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_balance' },
      timeoutMs: 15_000,
    });
  },

  async steadfastGetPayments(page = 1, sort: 'asc' | 'desc' = 'desc'): Promise<SteadFastPayment[]> {
    if (apiTestMode) return testModeApi.steadfastGetPayments();
    const res = await apiRequest<{ payments: SteadFastPayment[] }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_payments', page, sort },
      timeoutMs: 15_000,
    });
    return res.payments;
  },

  async steadfastFraudCheck(phone: string): Promise<FraudCheckResult> {
    if (apiTestMode) return testModeApi.steadfastFraudCheck(phone);
    const res = await apiRequest<{ data: FraudCheckResult }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'fraud_check', phone },
      timeoutMs: 15_000,
    });
    return res.data;
  },
};
