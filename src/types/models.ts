export type UserRole = 'admin' | 'user';

export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  createdBy?: string;
}

export interface Product {
  _id: string;
  name: string;
  sku: string;
  price: number;
  category: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderProductItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export type OrderSource = 'call' | 'message' | 'other';

export type OrderStatus = 'draft' | 'pending' | 'placed';

export type SteadFastDeliveryStatus =
  | 'in_review'
  | 'pending'
  | 'hold'
  | 'delivered_approval_pending'
  | 'partial_delivered_approval_pending'
  | 'cancelled_approval_pending'
  | 'unknown_approval_pending'
  | 'delivered'
  | 'partial_delivered'
  | 'cancelled'
  | 'exceptional'
  | 'unknown'
  // Return statuses from /status_with_return_status_by_cid/{id}
  | 'partial_delivered_return_proccessing'
  | 'partial_delivered_return_rider_assigned'
  | 'partial_delivered_return_received'
  | 'cancelled_return_proccessing'
  | 'cancelled_return_rider_assigned'
  | 'cancelled_return_received';

export interface SteadFastServiceAlert {
  message?: string;
  estimated_delay_minutes?: number | null;
  estimated_restoration_at?: string | null;
  alerts?: unknown[];
}

export interface Order {
  _id: string;
  invoice: string;
  recipient_name: string;
  recipient_phone: string;
  alternative_phone?: string;
  recipient_email?: string;
  recipient_address: string;
  cod_amount: number;
  weight?: number;
  delivery_type?: 0 | 1; // 0 = home delivery, 1 = point delivery
  exchange?: boolean;
  products: OrderProductItem[];
  manualProductText: string;
  note: string;
  rawInput?: string;
  source: OrderSource;
  status: OrderStatus;
  consignment_id: number | null;
  tracking_code: string | null;
  tracking_link?: string | null;
  delivery_status: SteadFastDeliveryStatus | null;
  service_alert?: SteadFastServiceAlert | null;
  placedAt: string | null;
  placedBy: string | null;
  placedByName: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type OrderInputMode = 'textarea' | 'form';
export type ProductInputMode = 'both' | 'select' | 'text';
export type LineFieldKey =
  | 'recipient_name'
  | 'recipient_phone'
  | 'recipient_address'
  | 'cod_amount'
  | 'product_or_note';

export type RequiredOrderFieldKey =
  | 'recipient_name'
  | 'recipient_phone'
  | 'recipient_address'
  | 'cod_amount'
  | 'product'
  | 'note';

export interface AppSettings {
  _id?: string;
  defaultOrderInputMode: OrderInputMode;
  productInputMode: ProductInputMode;
  lineByLineOrder: LineFieldKey[];
  requiredOrderFields?: RequiredOrderFieldKey[];
  autoCalculateCodFromProducts: boolean;
  defaultDeliveryCharge: number;
  defaultOrderWeight: number;
  invoicePrefix: string;
  steadfastBaseUrl: string;
  steadfastApiKey?: string;
  steadfastSecretKey?: string;
  hasSteadfastCredentials: boolean;
  updatedAt?: string;
}

// New /fraud_check/score/{phone} response
export type FraudVolumeBand = 'none' | 'low' | 'medium' | 'high' | 'very_high';

export interface FraudCheckResult {
  status?: number;
  phone: string;
  delivery_ratio: number | null;
  cancellation_ratio: number | null;
  volume_band: FraudVolumeBand | string;
  volume_range: string | null;
  delivered_count: number | null;
  cancelled_count: number | null;
  total_reports: number;
  fraud_categories: Record<string, number> | unknown[];
  score: number | null;
  level: string | null;
  reasons: string[];
  scoring_disabled: boolean;
  doubtful_reports: boolean;
}

export interface SteadFastTrackingEvent {
  consignment_id: number;
  tracking_type: number;
  text: string;
  created_at: string;
}

export interface SteadFastParcelStates {
  in_review: { count: number; cod_amount: number };
  delivery_processing: { count: number; cod_amount: number };
  cod_processing: { count: number; cod_amount: number };
  return_requests: { count: number };
}

export interface SteadFastStatsOutcome {
  count: number;
  cod_amount: number;
  share?: number;
}

export interface SteadFastStats {
  from: string;
  to: string;
  total: { count: number; cod_amount: number };
  success_rate: number;
  cancel_rate: number;
  delivered: SteadFastStatsOutcome;
  partial: SteadFastStatsOutcome;
  cancelled: SteadFastStatsOutcome;
  pending: SteadFastStatsOutcome;
  approval: SteadFastStatsOutcome;
}

export interface SteadFastPayment {
  payment_id: string;
  amount: number;
  method: string;
  due_bills: number;
  paid_bills: number;
  charges: number;
  total: number;
  status_label: string;
  created_at: string;
  ready_at?: string | null;
  paid_at?: string | null;
}

export interface SteadFastReturnRequest {
  id: number;
  user_id?: number;
  consignment_id: number;
  reason?: string | null;
  status: 'pending' | 'approved' | 'processing' | 'completed' | 'cancelled' | string;
  created_at: string;
  updated_at?: string;
}

export interface SteadFastPingResponse {
  status: number;
  message: string;
  service: string;
  version: string;
  time: string;
}

export interface SteadFastBulkItemResult {
  invoice: string;
  consignment_id: number | null;
  tracking_code: string | null;
  tracking_link?: string | null;
  status: string | null;
  error?: string | string[];
  error_message?: string;
}

export interface DatabaseHealth {
  mode: 'mongodb' | 'local';
  dbName: string;
  connected: boolean;
  message: string;
  counts?: {
    users: number;
    products: number;
    orders: number;
  };
}
