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

let authToken: string | null = null;
let customApiUrl: string | null = null;

export function setApiAuthToken(token: string | null) {
  authToken = token;
}

export function setCustomApiUrl(url: string | null) {
  customApiUrl = url ? url.trim().replace(/\/+$/, '') : null;
}

export function getCustomApiUrl(): string | null {
  return customApiUrl;
}

export function getApiBaseUrl(): string {
  if (customApiUrl) return customApiUrl;
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  if (Platform.OS === 'web') {
    return '';
  }

  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    const port = hostUri.split(':')[1] || '8081';
    return `http://${host}:${port}`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8081';
  }
  return 'http://localhost:8081';
}

async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const base = getApiBaseUrl();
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

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err: any) {
    throw new Error(
      `Cannot reach API server (${url}). Check that your server is running or update Server URL. ${err?.message || ''}`.trim()
    );
  }

  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected response (HTTP ${res.status})`);
  }

  if (!res.ok || json.success === false) {
    throw new Error(json.error || json.message || `Request failed (HTTP ${res.status})`);
  }
  return json as T;
}

export const api = {
  // Health
  async getHealth(): Promise<DatabaseHealth> {
    const res = await apiRequest<{ data: DatabaseHealth }>('/api/health');
    return res.data;
  },

  // Auth
  async login(
    email: string,
    password: string
  ): Promise<{
    token: string;
    user: User;
    settings: AppSettings;
    health: DatabaseHealth;
  }> {
    return apiRequest('/api/auth', {
      method: 'POST',
      body: { email, password },
    });
  },

  async getSession(): Promise<{
    user: User;
    settings: AppSettings;
    health: DatabaseHealth;
  }> {
    return apiRequest('/api/auth');
  },

  // Users (Admin)
  async listUsers(): Promise<User[]> {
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
    const res = await apiRequest<{ data: User }>('/api/users', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteUser(id: string): Promise<void> {
    await apiRequest(`/api/users?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Products
  async listProducts(): Promise<Product[]> {
    const res = await apiRequest<{ data: Product[] }>('/api/products');
    return res.data;
  },

  async createProduct(payload: {
    name: string;
    sku: string;
    price: number;
    category: string;
    active?: boolean;
  }): Promise<Product> {
    const res = await apiRequest<{ data: Product }>('/api/products', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async updateProduct(payload: {
    id: string;
    name?: string;
    sku?: string;
    price?: number;
    category?: string;
    active?: boolean;
  }): Promise<Product> {
    const res = await apiRequest<{ data: Product }>('/api/products', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteProduct(id: string): Promise<void> {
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
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.mine) q.set('mine', 'true');
    const qs = q.toString();
    const res = await apiRequest<{ data: Order[] }>(`/api/orders${qs ? `?${qs}` : ''}`);
    return res.data;
  },

  async getOrder(id: string): Promise<Order> {
    const res = await apiRequest<{ data: Order }>(
      `/api/orders?id=${encodeURIComponent(id)}`
    );
    return res.data;
  },

  async createOrders(
    orders: {
      invoice?: string;
      recipient_name: string;
      recipient_phone: string;
      alternative_phone?: string;
      recipient_email?: string;
      recipient_address: string;
      cod_amount: number;
      delivery_type?: 0 | 1;
      exchange?: boolean;
      products?: OrderProductItem[];
      manualProductText?: string;
      note?: string;
      rawInput?: string;
      source?: OrderSource;
    }[]
  ): Promise<{ data: Order[]; count: number }> {
    return apiRequest('/api/orders', {
      method: 'POST',
      body: { orders },
    });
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
    delivery_type?: 0 | 1;
    exchange?: boolean;
    products?: OrderProductItem[];
    manualProductText?: string;
    note?: string;
    source?: OrderSource;
  }): Promise<Order> {
    const res = await apiRequest<{ data: Order }>('/api/orders', {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async deleteOrder(id: string): Promise<void> {
    await apiRequest(`/api/orders?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Settings
  async getSettings(): Promise<AppSettings> {
    const res = await apiRequest<{ data: AppSettings }>('/api/settings');
    return res.data;
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const res = await apiRequest<{ data: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: patch,
    });
    return res.data;
  },

  // SteadFast Courier Limited API V1 (All 21 Endpoints)
  async steadfastPing(): Promise<SteadFastPingResponse> {
    const res = await apiRequest<{ data: SteadFastPingResponse }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'ping' },
    });
    return res.data;
  },

  async steadfastPlaceOrder(orderId: string): Promise<{
    message: string;
    data: Order;
  }> {
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'place_order', orderId },
    });
  },

  async steadfastBulkPlace(orderIds: string[]): Promise<{
    message: string;
    placedCount: number;
    failedCount: number;
    details: {
      invoice: string;
      status: 'success' | 'error';
      consignment_id?: number | null;
      tracking_code?: string | null;
      tracking_link?: string | null;
      error?: string;
    }[];
  }> {
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'bulk_place', orderIds },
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
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'check_status', ...params },
    });
  },

  async steadfastGetTrackings(invoice: string): Promise<SteadFastTrackingEvent[]> {
    const res = await apiRequest<{ tracking: SteadFastTrackingEvent[] }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'trackings_by_invoice', invoice },
    });
    return res.tracking;
  },

  async steadfastSyncAllStatuses(): Promise<{
    syncedCount: number;
    message: string;
  }> {
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'sync_all_statuses' },
    });
  },

  async steadfastGetParcelStates(): Promise<SteadFastParcelStates> {
    const res = await apiRequest<{ states: SteadFastParcelStates }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'parcel_states' },
    });
    return res.states;
  },

  async steadfastGetStats(opts?: { from?: string; to?: string }): Promise<SteadFastStats> {
    const res = await apiRequest<{ data: SteadFastStats }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'stats', ...opts },
    });
    return res.data;
  },

  async steadfastCreateReturnRequest(params: {
    consignment_id?: number;
    invoice?: string;
    tracking_code?: string;
    reason?: string;
  }): Promise<SteadFastReturnRequest> {
    const res = await apiRequest<{ data: SteadFastReturnRequest }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'create_return_request', ...params },
    });
    return res.data;
  },

  async steadfastGetReturnRequests(page = 1): Promise<any> {
    const res = await apiRequest<{ data: any }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_return_requests', page },
    });
    return res.data;
  },

  async steadfastGetBalance(): Promise<{ current_balance: number }> {
    return apiRequest('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_balance' },
    });
  },

  async steadfastGetPayments(page = 1, sort: 'asc' | 'desc' = 'desc'): Promise<SteadFastPayment[]> {
    const res = await apiRequest<{ payments: SteadFastPayment[] }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'get_payments', page, sort },
    });
    return res.payments;
  },

  async steadfastFraudCheck(phone: string): Promise<FraudCheckResult> {
    const res = await apiRequest<{ data: FraudCheckResult }>('/api/steadfast', {
      method: 'POST',
      body: { action: 'fraud_check', phone },
    });
    return res.data;
  },
};
