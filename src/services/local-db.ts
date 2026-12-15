import { AppSettings, DatabaseHealth, Order, Product, User } from '@/types/models';
import { localDbDriver } from './local-db-driver';
import { DbMode, LocalCacheSnapshot, SyncActionType, SyncQueueItem } from './local-db-types';

export type { DbMode, LocalCacheSnapshot, SyncActionType, SyncQueueItem };

/**
 * Generates a valid MongoDB-compatible 24-character hex ObjectId on the client
 * so optimistically created Orders and Products keep the exact same `_id`
 * before and after syncing with production MongoDB.
 */
export function generateClientObjectId(): string {
  const timestamp = Math.floor(Date.now() / 1000)
    .toString(16)
    .padStart(8, '0');
  let randomHex = '';
  for (let i = 0; i < 16; i++) {
    randomHex += Math.floor(Math.random() * 16).toString(16);
  }
  return `${timestamp}${randomHex}`;
}

export const localDb = {
  setMode(mode: DbMode): void {
    localDbDriver.setMode(mode);
  },

  getMode(): DbMode {
    return localDbDriver.getMode();
  },

  getDbName(): string {
    return localDbDriver.getDbName();
  },

  hydrateSnapshot(): Promise<LocalCacheSnapshot> {
    return localDbDriver.hydrateSnapshot();
  },

  saveSessionMeta(meta: {
    user?: User | null;
    settings?: AppSettings | null;
    health?: DatabaseHealth | null;
    lastSyncedAt?: string | null;
  }): Promise<void> {
    return localDbDriver.saveSessionMeta(meta);
  },

  async saveFullSyncSnapshot(data: {
    user: User;
    settings: AppSettings;
    health?: DatabaseHealth | null;
    orders: Order[];
    products: Product[];
    users?: User[];
    syncedAt: string;
  }): Promise<void> {
    await Promise.all([
      localDbDriver.saveSessionMeta({
        user: data.user,
        settings: data.settings,
        health: data.health ?? undefined,
        lastSyncedAt: data.syncedAt,
      }),
      localDbDriver.replaceOrders(data.orders),
      localDbDriver.replaceProducts(data.products),
      data.users ? localDbDriver.replaceUsers(data.users) : Promise.resolve(),
    ]);
  },

  replaceOrders(orders: Order[]): Promise<void> {
    return localDbDriver.replaceOrders(orders);
  },

  upsertOrders(orders: Order[]): Promise<void> {
    return localDbDriver.upsertOrders(orders);
  },

  deleteOrder(id: string): Promise<void> {
    return localDbDriver.deleteOrder(id);
  },

  getOrderById(id: string): Promise<Order | null> {
    return localDbDriver.getOrderById(id);
  },

  upsertDrafts(drafts: Order[]): Promise<void> {
    return localDbDriver.upsertDrafts(drafts);
  },

  deleteDraft(id: string): Promise<void> {
    return localDbDriver.deleteDraft(id);
  },

  getDraftById(id: string): Promise<Order | null> {
    return localDbDriver.getDraftById(id);
  },

  clearDrafts(): Promise<void> {
    return localDbDriver.clearDrafts();
  },

  replaceProducts(products: Product[]): Promise<void> {
    return localDbDriver.replaceProducts(products);
  },

  upsertProduct(product: Product): Promise<void> {
    return localDbDriver.upsertProduct(product);
  },

  deleteProduct(id: string): Promise<void> {
    return localDbDriver.deleteProduct(id);
  },

  replaceUsers(users: User[]): Promise<void> {
    return localDbDriver.replaceUsers(users);
  },

  upsertUser(user: User): Promise<void> {
    return localDbDriver.upsertUser(user);
  },

  deleteUser(id: string): Promise<void> {
    return localDbDriver.deleteUser(id);
  },

  getSyncQueue(): Promise<SyncQueueItem[]> {
    return localDbDriver.getSyncQueue();
  },

  async enqueueSync(action: SyncActionType, payload: any): Promise<SyncQueueItem> {
    const item: SyncQueueItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      action,
      payload,
      createdAt: new Date().toISOString(),
      retries: 0,
      lastError: null,
    };
    await localDbDriver.enqueueSync(item);
    return item;
  },

  removeSyncItem(id: string): Promise<void> {
    return localDbDriver.removeSyncItem(id);
  },

  updateSyncItemError(id: string, retries: number, lastError: string): Promise<void> {
    return localDbDriver.updateSyncItemError(id, retries, lastError);
  },

  clearAll(): Promise<void> {
    return localDbDriver.clearAll();
  },
};
