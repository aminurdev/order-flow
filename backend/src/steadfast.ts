import type {
  FraudCheckResult,
  Order,
  SteadFastBulkItemResult,
  SteadFastDeliveryStatus,
  SteadFastParcelStates,
  SteadFastPayment,
  SteadFastPingResponse,
  SteadFastReturnRequest,
  SteadFastServiceAlert,
  SteadFastStats,
  SteadFastTrackingEvent,
} from './types';

export interface SteadFastCredentials {
  apiKey: string;
  secretKey: string;
  baseUrl: string;
}

export interface SteadFastOrderPayload {
  invoice: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  weight?: number;
  note?: string;
  alternative_phone?: string;
  recipient_email?: string;
  item_description?: string;
  total_lot?: number;
  delivery_type?: 0 | 1;
  exchange?: boolean;
}

export interface SteadFastConsignment {
  consignment_id: number;
  invoice: string;
  tracking_code: string;
  tracking_link?: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  recipient_email?: string | null;
  alternative_phone?: string | null;
  item_description?: string | null;
  total_lot?: number;
  cod_amount: number;
  exchange?: boolean;
  status: SteadFastDeliveryStatus;
  note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SteadFastSingleResponse {
  status: number;
  message: string;
  consignment?: SteadFastConsignment;
  service_alert?: SteadFastServiceAlert;
  code?: string;
  retryable?: boolean;
  errors?: Record<string, string[]>;
}

export interface SteadFastBulkResponse {
  status: number;
  message: string;
  data: SteadFastBulkItemResult[];
}

export interface SteadFastStatusResponse {
  status: number;
  delivery_status: SteadFastDeliveryStatus;
}

export interface SteadFastBalanceResponse {
  status: number;
  current_balance: number;
}

export interface SteadFastPickupPayload {
  address_id: number;
  police_station_id: number;
  address: string;
  contact_number: string;
  note?: string;
  estim_qty?: number;
}

export interface SteadFastReturnPayload {
  consignment_id?: number;
  invoice?: string;
  tracking_code?: string;
  reason?: string;
}

export class SteadFastApiError extends Error {
  status: number;
  code?: string;
  retryable?: boolean;
  errors?: Record<string, string[]>;

  constructor(
    message: string,
    opts: {
      status: number;
      code?: string;
      retryable?: boolean;
      errors?: Record<string, string[]>;
    }
  ) {
    super(message);
    this.name = 'SteadFastApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.retryable = opts.retryable;
    this.errors = opts.errors;
  }
}

function buildHeaders(creds: SteadFastCredentials, isPost = false): Record<string, string> {
  const headers: Record<string, string> = {
    'Api-Key': creds.apiKey.trim(),
    'Secret-Key': creds.secretKey.trim(),
    Accept: 'application/json',
  };
  if (isPost) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function cleanBaseUrl(url?: string): string {
  return (url || 'https://portal.packzy.com/api/v1').trim().replace(/\/+$/, '');
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeBdPhone(phone: string): string {
  let cleaned = phone.replace(/[০-৯]/g, (d) => BENGALI_DIGITS[d] || d);
  cleaned = cleaned.replace(/[^\d]/g, '');
  if (cleaned.startsWith('880') && cleaned.length === 13) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('88') && cleaned.length === 13) {
    cleaned = cleaned.slice(2);
  }
  return cleaned;
}

export function buildItemDescription(order: Order): string | undefined {
  const parts: string[] = [];
  if (order.products?.length) {
    parts.push(
      order.products
        .map((p) => (p.quantity > 1 ? `${p.name} x${p.quantity}` : p.name))
        .join(', ')
    );
  }
  if (order.manualProductText?.trim()) {
    parts.push(order.manualProductText.trim());
  }
  const combined = parts.join(' | ').trim();
  return combined ? combined.slice(0, 255) : undefined;
}

export function calculateTotalLot(order: Order): number {
  if (!order.products?.length) return 1;
  const total = order.products.reduce((sum, p) => sum + Math.max(1, Number(p.quantity || 1)), 0);
  return Math.max(1, total);
}

export function validateOrderForSteadFast(order: Order): string | null {
  const invoice = order.invoice.trim();
  if (!invoice || invoice.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(invoice)) {
    return 'Invoice must be 1–100 chars (letters, digits, hyphens, underscores only).';
  }
  if (!order.recipient_name.trim() || order.recipient_name.trim().length > 100) {
    return 'Recipient name is required (max 100 characters).';
  }
  const phone = normalizeBdPhone(order.recipient_phone);
  if (!/^01\d{9}$/.test(phone)) {
    return `Recipient phone must be 11 digits starting with 01 (got "${order.recipient_phone}").`;
  }
  if (order.alternative_phone?.trim()) {
    const alt = normalizeBdPhone(order.alternative_phone);
    if (!/^01\d{9}$/.test(alt)) {
      return `Alternative phone must be 11 digits starting with 01 (got "${order.alternative_phone}").`;
    }
  }
  if (!order.recipient_address.trim() || order.recipient_address.trim().length > 490) {
    return 'Recipient address is required (max 490 characters).';
  }
  const cod = Number(order.cod_amount);
  if (Number.isNaN(cod) || cod < 0 || cod > 1_000_000) {
    return 'COD amount must be between 0 and 1,000,000 BDT.';
  }
  return null;
}

export function orderToSteadFastPayload(
  order: Order,
  defaultWeight = 0.5
): SteadFastOrderPayload {
  const rawWeight = Number(order.weight ?? defaultWeight ?? 0.5);
  const resolvedWeight =
    Number.isFinite(rawWeight) && rawWeight > 0 ? Math.round(rawWeight * 1000) / 1000 : 0.5;
  const payload: SteadFastOrderPayload = {
    invoice: order.invoice.trim().slice(0, 100),
    recipient_name: order.recipient_name.trim().slice(0, 100),
    recipient_phone: normalizeBdPhone(order.recipient_phone),
    recipient_address: order.recipient_address.trim().slice(0, 490),
    cod_amount: Number(order.cod_amount),
    weight: resolvedWeight,
  };

  if (order.note?.trim()) {
    payload.note = order.note.trim().slice(0, 480);
  }
  if (order.alternative_phone?.trim()) {
    const alt = normalizeBdPhone(order.alternative_phone);
    if (/^01\d{9}$/.test(alt)) payload.alternative_phone = alt;
  }
  if (order.recipient_email?.trim()) {
    payload.recipient_email = order.recipient_email.trim();
  }
  const itemDesc = buildItemDescription(order);
  if (itemDesc) {
    payload.item_description = itemDesc;
  }
  payload.total_lot = calculateTotalLot(order);
  if (order.delivery_type === 0 || order.delivery_type === 1) {
    payload.delivery_type = order.delivery_type;
  }
  if (typeof order.exchange === 'boolean') {
    payload.exchange = order.exchange;
  }

  return payload;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new SteadFastApiError(
      `SteadFast returned unexpected response (HTTP ${res.status}): ${text.slice(0, 160)}`,
      { status: res.status }
    );
  }
}

function mapHttpError(res: { status: number }, data: any): SteadFastApiError {
  if (res.status === 401) {
    return new SteadFastApiError(
      'Invalid or revoked SteadFast Api-Key / Secret-Key (401). Fix keys before retrying.',
      { status: 401 }
    );
  }
  if (res.status === 403) {
    return new SteadFastApiError(
      data?.message || 'SteadFast account is inactive or KYC verification is required (403).',
      { status: 403 }
    );
  }
  if (res.status === 429) {
    return new SteadFastApiError(
      data?.message || 'SteadFast rate limit exceeded (429). Please wait before trying again.',
      { status: 429 }
    );
  }
  if (res.status === 409) {
    return new SteadFastApiError(data?.message || 'Request already exists (409).', {
      status: 409,
      code: data?.code,
    });
  }

  const fieldErrors =
    data?.errors && typeof data.errors === 'object'
      ? Object.values(data.errors as Record<string, string[]>).flat().join(' ')
      : '';

  const message =
    fieldErrors || data?.message || `SteadFast API error (HTTP ${res.status})`;

  return new SteadFastApiError(message, {
    status: res.status,
    code: data?.code,
    retryable: Boolean(data?.retryable),
    errors: data?.errors,
  });
}

async function requestSteadFast<T = any>(
  creds: SteadFastCredentials,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);

  let res: Response;
  try {
    res = await fetch(`${cleanBaseUrl(creds.baseUrl)}${path}`, {
      method,
      headers: buildHeaders(creds, method === 'POST'),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new SteadFastApiError('SteadFast API request timed out.', {
        status: 504,
        retryable: true,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const data = await parseJsonSafe(res);
  if (!res.ok) throw mapHttpError(res, data);
  if (typeof data?.status === 'number' && data.status >= 400) {
    throw mapHttpError({ status: data.status }, data);
  }

  return data as T;
}

export const steadfastApi = {
  async ping(baseUrl?: string): Promise<SteadFastPingResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${cleanBaseUrl(baseUrl)}/ping`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw mapHttpError(res, data);
      return data as SteadFastPingResponse;
    } finally {
      clearTimeout(timer);
    }
  },

  async createOrder(
    creds: SteadFastCredentials,
    payload: SteadFastOrderPayload
  ): Promise<SteadFastSingleResponse> {
    return requestSteadFast<SteadFastSingleResponse>(creds, '/create_order', {
      method: 'POST',
      body: payload,
    });
  },

  async bulkCreateOrdersExtended(
    creds: SteadFastCredentials,
    items: SteadFastOrderPayload[]
  ): Promise<SteadFastBulkResponse> {
    if (items.length === 0) throw new Error('No orders selected.');
    if (items.length > 500) throw new Error('Maximum 500 orders per bulk request.');
    return requestSteadFast<SteadFastBulkResponse>(
      creds,
      '/create_order/bulk-order/extended',
      {
        method: 'POST',
        body: { data: items },
        timeoutMs: 25_000,
      }
    );
  },

  async getStatusWithReturnByCid(
    creds: SteadFastCredentials,
    consignmentId: string | number
  ): Promise<SteadFastStatusResponse> {
    return requestSteadFast<SteadFastStatusResponse>(
      creds,
      `/status_with_return_status_by_cid/${encodeURIComponent(String(consignmentId).trim())}`
    );
  },

  async getStatusByInvoice(
    creds: SteadFastCredentials,
    invoice: string
  ): Promise<SteadFastStatusResponse> {
    return requestSteadFast<SteadFastStatusResponse>(
      creds,
      `/status_by_invoice/${encodeURIComponent(invoice.trim())}`
    );
  },

  async getStatusByTrackingCode(
    creds: SteadFastCredentials,
    trackingCode: string
  ): Promise<SteadFastStatusResponse> {
    return requestSteadFast<SteadFastStatusResponse>(
      creds,
      `/status_by_trackingcode/${encodeURIComponent(trackingCode.trim())}`
    );
  },

  async getTrackingsByInvoice(
    creds: SteadFastCredentials,
    invoice: string
  ): Promise<{ status: number; tracking: SteadFastTrackingEvent[] }> {
    const res = await requestSteadFast<{
      status: number;
      tracking?: SteadFastTrackingEvent[];
    }>(creds, `/trackings_by_invoice/${encodeURIComponent(invoice.trim())}`);
    return {
      status: res.status ?? 200,
      tracking: Array.isArray(res.tracking) ? res.tracking : [],
    };
  },

  async getParcelStates(
    creds: SteadFastCredentials
  ): Promise<{ status: number; states: SteadFastParcelStates }> {
    return requestSteadFast(creds, '/parcel_states');
  },

  async getParcelsByState(
    creds: SteadFastCredentials,
    state: 'in_review' | 'delivery_processing' | 'cod_processing' | 'return_requests',
    opts?: { page?: number; per_page?: number; sort?: 'asc' | 'desc' }
  ): Promise<{ status: number; state: string; data: any[]; meta: any }> {
    const q = new URLSearchParams();
    if (opts?.page) q.set('page', String(opts.page));
    if (opts?.per_page) q.set('per_page', String(opts.per_page));
    if (opts?.sort) q.set('sort', opts.sort);
    const qs = q.toString();
    return requestSteadFast(
      creds,
      `/parcel_states/${encodeURIComponent(state)}${qs ? `?${qs}` : ''}`
    );
  },

  async getStats(
    creds: SteadFastCredentials,
    opts?: { from?: string; to?: string }
  ): Promise<SteadFastStats> {
    const q = new URLSearchParams();
    if (opts?.from) q.set('from', opts.from);
    if (opts?.to) q.set('to', opts.to);
    const qs = q.toString();
    return requestSteadFast<SteadFastStats>(creds, `/stats${qs ? `?${qs}` : ''}`);
  },

  async createPickupRequest(
    creds: SteadFastCredentials,
    payload: SteadFastPickupPayload
  ): Promise<{ message: string; data: any }> {
    return requestSteadFast(creds, '/create_pickup_request', {
      method: 'POST',
      body: payload,
    });
  },

  async createReturnRequest(
    creds: SteadFastCredentials,
    payload: SteadFastReturnPayload
  ): Promise<SteadFastReturnRequest> {
    return requestSteadFast<SteadFastReturnRequest>(creds, '/create_return_request', {
      method: 'POST',
      body: payload,
    });
  },

  async getReturnRequests(creds: SteadFastCredentials, page = 1): Promise<any> {
    return requestSteadFast(creds, `/get_return_requests?page=${page}`);
  },

  async getReturnRequest(creds: SteadFastCredentials, id: string | number): Promise<any> {
    return requestSteadFast(creds, `/get_return_request/${encodeURIComponent(String(id))}`);
  },

  async getBalance(creds: SteadFastCredentials): Promise<SteadFastBalanceResponse> {
    return requestSteadFast<SteadFastBalanceResponse>(creds, '/get_balance');
  },

  async getPayments(
    creds: SteadFastCredentials,
    opts?: { sort?: 'asc' | 'desc'; page?: number }
  ): Promise<{ payments: SteadFastPayment[]; message?: string }> {
    const q = new URLSearchParams();
    q.set('sort', opts?.sort || 'desc');
    q.set('page', String(opts?.page || 1));
    return requestSteadFast(creds, `/payments?${q.toString()}`);
  },

  async getPaymentDetail(
    creds: SteadFastCredentials,
    paymentId: string | number
  ): Promise<any> {
    const digitsOnly = String(paymentId).replace(/\D/g, '');
    if (!digitsOnly) throw new Error('Payment ID must contain digits.');
    return requestSteadFast(creds, `/payments/${digitsOnly}`);
  },

  async getPoliceStations(creds: SteadFastCredentials): Promise<any> {
    return requestSteadFast(creds, '/police_stations');
  },

  async fraudCheckScore(
    creds: SteadFastCredentials,
    phone: string
  ): Promise<FraudCheckResult> {
    const normalized = normalizeBdPhone(phone);
    if (!/^01\d{9}$/.test(normalized)) {
      throw new SteadFastApiError('Phone number must be 11 digits starting with 01.', {
        status: 400,
      });
    }
    const data = await requestSteadFast<any>(
      creds,
      `/fraud_check/score/${encodeURIComponent(normalized)}`
    );
    return {
      status: data.status ?? 200,
      phone: data.phone || normalized,
      delivery_ratio:
        typeof data.delivery_ratio === 'number' ? data.delivery_ratio : null,
      cancellation_ratio:
        typeof data.cancellation_ratio === 'number' ? data.cancellation_ratio : null,
      volume_band: data.volume_band || 'none',
      volume_range: data.volume_range ?? null,
      delivered_count:
        typeof data.delivered_count === 'number' ? data.delivered_count : null,
      cancelled_count:
        typeof data.cancelled_count === 'number' ? data.cancelled_count : null,
      total_reports: Number(data.total_reports ?? 0),
      fraud_categories: data.fraud_categories ?? [],
      score: data.score ?? null,
      level: data.level ?? null,
      reasons: Array.isArray(data.reasons) ? data.reasons : [],
      scoring_disabled: Boolean(data.scoring_disabled ?? true),
      doubtful_reports: Boolean(data.doubtful_reports ?? false),
    };
  },
};
