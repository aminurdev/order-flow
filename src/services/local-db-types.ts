import { AppSettings, DatabaseHealth, Order, Product, User } from '@/types/models';

export type DbMode = 'live' | 'test';

export type SyncActionType =
  | 'order_create'
  | 'order_update'
  | 'order_delete'
  | 'product_create'
  | 'product_update'
  | 'product_delete'
  | 'settings_update';

export interface SyncQueueItem {
  id: string;
  action: SyncActionType;
  payload: any;
  createdAt: string;
  retries: number;
  lastError?: string | null;
}

export interface LocalCacheSnapshot {
  user: User | null;
  settings: AppSettings | null;
  health: DatabaseHealth | null;
  orders: Order[];
  drafts: Order[];
  products: Product[];
  users: User[];
  lastSyncedAt: string | null;
  pendingSyncCount: number;
}

export interface LocalDbDriver {
  setMode(mode: DbMode): void;
  getMode(): DbMode;
  getDbName(): string;
  hydrateSnapshot(): Promise<LocalCacheSnapshot>;
  saveSessionMeta(meta: {
    user?: User | null;
    settings?: AppSettings | null;
    health?: DatabaseHealth | null;
    lastSyncedAt?: string | null;
  }): Promise<void>;
  replaceOrders(orders: Order[]): Promise<void>;
  upsertOrders(orders: Order[]): Promise<void>;
  deleteOrder(id: string): Promise<void>;
  getOrderById(id: string): Promise<Order | null>;
  upsertDrafts(drafts: Order[]): Promise<void>;
  deleteDraft(id: string): Promise<void>;
  getDraftById(id: string): Promise<Order | null>;
  clearDrafts(): Promise<void>;
  replaceProducts(products: Product[]): Promise<void>;
  upsertProduct(product: Product): Promise<void>;
  deleteProduct(id: string): Promise<void>;
  replaceUsers(users: User[]): Promise<void>;
  upsertUser(user: User): Promise<void>;
  deleteUser(id: string): Promise<void>;
  getSyncQueue(): Promise<SyncQueueItem[]>;
  enqueueSync(item: SyncQueueItem): Promise<void>;
  removeSyncItem(id: string): Promise<void>;
  updateSyncItemError(id: string, retries: number, lastError: string): Promise<void>;
  clearAll(): Promise<void>;
}
