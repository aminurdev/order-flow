import { MaterialIcons } from '@expo/vector-icons';
import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EASE_OUT, SteadfastTheme } from '@/constants/steadfast-theme';
import {
  api,
  ApiError,
  CreateOrderInput,
  CreateProductInput,
  getApiBaseUrl,
  setApiAuthToken,
  setApiTestMode,
  setCustomApiUrl,
  UpdateOrderInput,
  UpdateProductInput,
} from '@/services/api';
import { generateClientObjectId, localDb } from '@/services/local-db';
import {
  buildTestHealth,
  hydrateOrSeedTestDb,
  resetTestDatabase,
} from '@/services/test-mode-service';
import { tokenStorage } from '@/services/token-storage';
import {
  AppSettings,
  DatabaseHealth,
  Order,
  Product,
  User,
} from '@/types/models';
import { generateInvoiceId } from '@/utils/order-parser';

const TOAST_ENTER = FadeInDown.duration(200)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);
const TOAST_EXIT = FadeOutDown.duration(160)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);

const BACKGROUND_SYNC_INTERVAL_MS = 45_000;
const RESUME_SYNC_DEBOUNCE_MS = 10_000;

interface ToastState {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

type ShowToastFn = (message: string, type?: 'info' | 'success' | 'error') => void;

function ToastOverlay({
  register,
}: {
  register: (fn: ShowToastFn | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const show: ShowToastFn = (message, type = 'info') => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setToast({ id: Date.now(), message, type });
      timerRef.current = setTimeout(() => {
        setToast(null);
      }, 2800);
    };
    register(show);
    return () => {
      register(null);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [register]);

  if (!toast) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.toastWrap, { bottom: Math.max(insets.bottom, 16) + 74 }]}
    >
      <Animated.View
        key={toast.id}
        entering={TOAST_ENTER}
        exiting={TOAST_EXIT}
        style={[
          styles.toastPill,
          toast.type === 'error' && styles.toastError,
          toast.type === 'success' && styles.toastSuccess,
        ]}
      >
        <MaterialIcons
          name={
            toast.type === 'success'
              ? 'check-circle'
              : toast.type === 'error'
              ? 'error-outline'
              : 'info-outline'
          }
          size={18}
          color="#FFFFFF"
        />
        <Text style={styles.toastText} selectable>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

interface AppContextValue {
  user: User | null;
  isAdmin: boolean;
  isTestMode: boolean;
  isBooting: boolean;
  settings: AppSettings;
  health: DatabaseHealth | null;
  products: Product[];
  orders: Order[];
  drafts: Order[];
  users: User[];
  loadingOrders: boolean;
  hasLoadedOrders: boolean;
  ordersError: string | null;
  loadingProducts: boolean;
  hasLoadedProducts: boolean;
  productsError: string | null;
  steadfastBalance: number | null;
  loadingBalance: boolean;
  apiBaseUrl: string;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;

  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  enterTestMode: () => Promise<void>;
  exitTestMode: () => Promise<void>;
  resetTestData: () => Promise<void>;
  saveApiUrl: (url: string) => Promise<void>;
  syncNow: (opts?: { silent?: boolean }) => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  refreshProducts: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshBalance: () => Promise<void>;

  // Local-only draft workflow (stays on device until verified and submitted to real DB)
  createDraftsLocal: (inputs: CreateOrderInput[]) => Promise<Order[]>;
  updateDraftLocal: (payload: UpdateOrderInput) => Promise<Order | null>;
  deleteDraftLocal: (id: string) => Promise<void>;
  verifyDraftToOrder: (id: string) => Promise<Order | null>;
  verifyAllDrafts: () => Promise<Order[]>;

  // Zero-latency local-first CRUD (writes to local SQLite immediately, syncs in background)
  createOrdersLocal: (inputs: CreateOrderInput[]) => Promise<Order[]>;
  updateOrderLocal: (payload: UpdateOrderInput) => Promise<Order | null>;
  deleteOrderLocal: (id: string) => Promise<void>;
  upsertOrdersCache: (orders: Order[]) => Promise<void>;
  createProductLocal: (payload: CreateProductInput) => Promise<Product>;
  updateProductLocal: (payload: UpdateProductInput) => Promise<Product | null>;
  deleteProductLocal: (id: string) => Promise<void>;
  upsertUserCache: (user: User) => Promise<void>;
  deleteUserCache: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const DEFAULT_CLIENT_SETTINGS: AppSettings = {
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
  steadfastBaseUrl: 'https://portal.packzy.com/api/v1',
  hasSteadfastCredentials: false,
};

function normalizeWeightValue(raw?: number | null, fallback = 0.5): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0 && n <= 1000) {
    return Math.round(n * 1000) / 1000;
  }
  const fb = Number(fallback);
  if (Number.isFinite(fb) && fb > 0 && fb <= 1000) {
    return Math.round(fb * 1000) / 1000;
  }
  return 0.5;
}

function normalizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_CLIENT_SETTINGS,
    ...(raw || {}),
  };
  merged.defaultOrderWeight = normalizeWeightValue(merged.defaultOrderWeight, 0.5);
  return merged;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isTestMode, setIsTestMode] = useState(false);
  const [isBooting, setIsBooting] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [health, setHealth] = useState<DatabaseHealth | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [hasLoadedProducts, setHasLoadedProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [drafts, setDrafts] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [users, setUsers] = useState<User[]>([]);

  const [steadfastBalance, setSteadfastBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => getApiBaseUrl());

  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const toastHandlerRef = useRef<ShowToastFn | null>(null);
  const registerToastHandler = useCallback((fn: ShowToastFn | null) => {
    toastHandlerRef.current = fn;
  }, []);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const lastSyncAttemptRef = useRef<number>(0);
  const isTestModeRef = useRef(false);
  const modeVersionRef = useRef(0);
  const userRef = useRef<User | null>(null);
  const settingsRef = useRef<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const ordersRef = useRef<Order[]>([]);
  const draftsRef = useRef<Order[]>([]);
  const productsRef = useRef<Product[]>([]);
  const usersRef = useRef<User[]>([]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  const showToast = useCallback(
    (message: string, type: 'info' | 'success' | 'error' = 'info') => {
      toastHandlerRef.current?.(message, type);
    },
    []
  );

  const updateTestHealthCounts = useCallback(
    (counts?: { orders?: number; products?: number; users?: number }) => {
      if (!isTestModeRef.current) return;
      const nextHealth = buildTestHealth({
        orders: counts?.orders ?? ordersRef.current.length,
        products: counts?.products ?? productsRef.current.length,
        users: counts?.users ?? usersRef.current.length,
      });
      setHealth(nextHealth);
      void localDb.saveSessionMeta({ health: nextHealth }).catch(() => {});
    },
    []
  );

  const clearSessionState = useCallback(async () => {
    setApiAuthToken(null);
    await Promise.all([
      tokenStorage.removeToken().catch(() => {}),
      localDb.clearAll().catch(() => {}),
    ]);
    setUser(null);
    setOrders([]);
    setDrafts([]);
    setHasLoadedOrders(false);
    setOrdersError(null);
    setProducts([]);
    setHasLoadedProducts(false);
    setProductsError(null);
    setUsers([]);
    setSteadfastBalance(null);
    setHealth(null);
    setPendingSyncCount(0);
    setLastSyncedAt(null);
  }, []);

  /**
   * Two-way background sync engine:
   * 1. Flushes queued local mutations to production MongoDB in FIFO order.
   * 2. Pulls latest production snapshot via single GET /api/sync and writes atomically to local SQLite.
   * In Test Mode, never touches network — refreshes directly from isolated Test SQLite DB.
   */
  const syncNow = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (isTestModeRef.current) {
        setIsSyncing(true);
        try {
          const snap = await hydrateOrSeedTestDb();
          if (!isTestModeRef.current) return;
          setUser(snap.user);
          setSettings(normalizeSettings(snap.settings));
          setHealth(snap.health);
          setOrders(snap.orders);
          setDrafts(snap.drafts || []);
          setHasLoadedOrders(true);
          setOrdersError(null);
          setProducts(snap.products);
          setHasLoadedProducts(true);
          setProductsError(null);
          setUsers(snap.users);
          setLastSyncedAt(new Date().toISOString());
          setPendingSyncCount(0);
        } finally {
          setIsSyncing(false);
        }
        return;
      }

      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }

      const startVersion = modeVersionRef.current;
      const isStale = () => modeVersionRef.current !== startVersion || isTestModeRef.current;

      const task = (async () => {
        lastSyncAttemptRef.current = Date.now();
        setIsSyncing(true);
        let authExpired = false;
        let queueBlockedByNetwork = false;

        try {
          // Phase 1: Push pending local writes to production DB
          const queue = await localDb.getSyncQueue();
          if (isStale()) return;
          setPendingSyncCount(queue.length);

          for (const item of queue) {
            if (isStale()) return;
            try {
              if (item.action === 'order_create') {
                const res = await api.createOrders(item.payload.orders);
                if (isStale()) return;
                const createdList = Array.isArray(res.data) ? res.data : [res.data];
                await localDb.upsertOrders(createdList);
              } else if (item.action === 'order_update') {
                const updated = await api.updateOrder(item.payload);
                if (isStale()) return;
                await localDb.upsertOrders([updated]);
              } else if (item.action === 'order_delete') {
                await api.deleteOrder(item.payload.id);
                if (isStale()) return;
              } else if (item.action === 'product_create') {
                const created = await api.createProduct(item.payload);
                if (isStale()) return;
                await localDb.upsertProduct(created);
              } else if (item.action === 'product_update') {
                const updated = await api.updateProduct(item.payload);
                if (isStale()) return;
                await localDb.upsertProduct(updated);
              } else if (item.action === 'product_delete') {
                await api.deleteProduct(item.payload.id);
                if (isStale()) return;
              } else if (item.action === 'settings_update') {
                const updated = await api.updateSettings(item.payload);
                if (isStale()) return;
                await localDb.saveSessionMeta({ settings: normalizeSettings(updated) });
              }

              await localDb.removeSyncItem(item.id);
              setPendingSyncCount((prev) => Math.max(0, prev - 1));
            } catch (err: any) {
              if (isStale()) return;
              if (err instanceof ApiError && err.status === 401) {
                authExpired = true;
                break;
              }
              if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
                // Permanent server rejection (e.g. 403 order locked by admin or 404/400)
                await localDb.removeSyncItem(item.id);
                setPendingSyncCount((prev) => Math.max(0, prev - 1));
                showToast(err.message || 'Change rejected by server', 'error');
                continue;
              }
              // Transient network or 5xx error — keep queued for automatic retry
              await localDb.updateSyncItemError(
                item.id,
                item.retries + 1,
                err?.message || 'Network error'
              );
              queueBlockedByNetwork = true;
              break;
            }
          }

          if (isStale()) return;

          if (authExpired) {
            await clearSessionState();
            showToast('Session expired. Please sign in again.', 'error');
            return;
          }

          // Phase 2: Pull fresh production snapshot ONLY when no pending local writes remain
          // so local optimistic changes are never overwritten while offline.
          if (!queueBlockedByNetwork) {
            const snapshot = await api.syncAll();
            if (isStale()) return;
            const normalizedSettings = normalizeSettings(snapshot.settings);
            await localDb.saveFullSyncSnapshot({
              user: snapshot.user,
              settings: normalizedSettings,
              health: snapshot.health,
              orders: snapshot.orders,
              products: snapshot.products,
              users: snapshot.users,
              syncedAt: snapshot.syncedAt,
            });
            if (isStale()) return;

            setUser(snapshot.user);
            setSettings(normalizedSettings);
            setHealth(snapshot.health);
            setOrders(snapshot.orders);
            setHasLoadedOrders(true);
            setOrdersError(null);
            setProducts(snapshot.products);
            setHasLoadedProducts(true);
            setProductsError(null);
            if (snapshot.users) {
              setUsers(snapshot.users);
            }
            setLastSyncedAt(snapshot.syncedAt);
            setPendingSyncCount(0);
          }
        } catch (err: any) {
          if (isStale()) return;
          if (err instanceof ApiError && err.status === 401) {
            await clearSessionState();
            showToast('Session expired. Please sign in again.', 'error');
            return;
          }
          if (!opts.silent) {
            showToast(err?.message || 'Could not sync with server', 'error');
          }
        } finally {
          if (!isStale()) {
            setIsSyncing(false);
          }
          syncInFlightRef.current = null;
        }
      })();

      syncInFlightRef.current = task;
      return task;
    },
    [clearSessionState, showToast]
  );

  // Instant Cold Start (< 30ms): hydrate from local SQLite DB (or Test SQLite DB if Test Mode is active),
  // hide SplashScreen immediately, and run background sync without blocking UI in Live Mode.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedApiUrl, savedTestMode, storedToken] = await Promise.all([
          tokenStorage.getApiUrl().catch(() => null),
          tokenStorage.getTestMode().catch(() => false),
          tokenStorage.getToken().catch(() => null),
        ]);

        if (!active) return;

        if (savedApiUrl) {
          setCustomApiUrl(savedApiUrl);
          setApiBaseUrl(getApiBaseUrl());
        }

        if (savedTestMode) {
          localDb.setMode('test');
          setApiTestMode(true);
          isTestModeRef.current = true;
          setIsTestMode(true);

          const snap = await hydrateOrSeedTestDb();
          if (!active) return;

          setUser(snap.user);
          setSettings(normalizeSettings(snap.settings));
          setHealth(snap.health);
          setOrders(snap.orders);
          setDrafts(snap.drafts || []);
          setHasLoadedOrders(true);
          setProducts(snap.products);
          setHasLoadedProducts(true);
          setUsers(snap.users);
          setLastSyncedAt(snap.lastSyncedAt);
          setPendingSyncCount(0);
          setIsBooting(false);
          return;
        }

        localDb.setMode('live');
        setApiTestMode(false);
        isTestModeRef.current = false;
        setIsTestMode(false);

        const cached = await localDb.hydrateSnapshot().catch(() => null);
        if (!active) return;

        if (storedToken) {
          setApiAuthToken(storedToken);

          if (cached?.user) {
            // Hydrate entire workspace instantly from local SQLite DB!
            setUser(cached.user);
            if (cached.settings) setSettings(normalizeSettings(cached.settings));
            if (cached.health) setHealth(cached.health);
            setOrders(cached.orders);
            setDrafts(cached.drafts || []);
            setHasLoadedOrders(true);
            setProducts(cached.products);
            setHasLoadedProducts(true);
            setUsers(cached.users);
            setLastSyncedAt(cached.lastSyncedAt);
            setPendingSyncCount(cached.pendingSyncCount);
            setIsBooting(false);

            // Non-blocking background sync with production DB
            void syncNow({ silent: true });
            return;
          }

          // Upgrade path: token existed before local cache DB was added — fetch once with bounded timeout
          try {
            const snapshot = await api.syncAll();
            if (!active) return;
            const normalizedSettings = normalizeSettings(snapshot.settings);
            await localDb.saveFullSyncSnapshot({
              user: snapshot.user,
              settings: normalizedSettings,
              health: snapshot.health,
              orders: snapshot.orders,
              products: snapshot.products,
              users: snapshot.users,
              syncedAt: snapshot.syncedAt,
            });
            setUser(snapshot.user);
            setSettings(normalizedSettings);
            setHealth(snapshot.health);
            setOrders(snapshot.orders);
            setHasLoadedOrders(true);
            setProducts(snapshot.products);
            setHasLoadedProducts(true);
            if (snapshot.users) setUsers(snapshot.users);
            setLastSyncedAt(snapshot.syncedAt);
          } catch (err: any) {
            if (err instanceof ApiError && err.status === 401) {
              setApiAuthToken(null);
              await tokenStorage.removeToken().catch(() => {});
            }
          }
        }
      } finally {
        if (active) setIsBooting(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [syncNow]);

  // Automatic background sync when returning to foreground + periodic interval while logged in (Live Mode only)
  useEffect(() => {
    if (!user || isTestMode) return;

    const handleAppState = (nextState: AppStateStatus) => {
      if (
        nextState === 'active' &&
        !isTestModeRef.current &&
        Date.now() - lastSyncAttemptRef.current > RESUME_SYNC_DEBOUNCE_MS
      ) {
        void syncNow({ silent: true });
      }
    };

    const sub = AppState.addEventListener('change', handleAppState);
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && !isTestModeRef.current) {
        void syncNow({ silent: true });
      }
    }, BACKGROUND_SYNC_INTERVAL_MS);

    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [user, isTestMode, syncNow]);

  const triggerBackgroundSync = useCallback(() => {
    if (isTestModeRef.current) return;
    void syncNow({ silent: true });
  }, [syncNow]);

  const refreshOrders = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      await syncNow({ silent: false });
    } finally {
      setLoadingOrders(false);
    }
  }, [syncNow]);

  const refreshProducts = useCallback(async () => {
    setLoadingProducts(true);
    setProductsError(null);
    try {
      await syncNow({ silent: false });
    } finally {
      setLoadingProducts(false);
    }
  }, [syncNow]);

  const refreshUsers = useCallback(async () => {
    if (!isTestModeRef.current && userRef.current?.role !== 'admin') return;
    try {
      const list = await api.listUsers();
      setUsers(list);
      await localDb.replaceUsers(list);
    } catch (err: any) {
      showToast(err?.message || 'Could not load users', 'error');
    }
  }, [showToast]);

  const refreshSettings = useCallback(async () => {
    try {
      const next = normalizeSettings(await api.getSettings());
      setSettings(next);
      await localDb.saveSessionMeta({ settings: next });
    } catch {
      // Ignore silent refresh errors
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
      await localDb.saveSessionMeta({ health: h });
    } catch {
      // Ignore
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    setLoadingBalance(true);
    try {
      const res = await api.steadfastGetBalance();
      setSteadfastBalance(res.current_balance);
    } catch (err: any) {
      showToast(err?.message || 'Could not fetch SteadFast balance', 'error');
    } finally {
      setLoadingBalance(false);
    }
  }, [showToast]);

  const refreshAll = useCallback(async () => {
    await syncNow({ silent: false });
  }, [syncNow]);

  const saveApiUrl = useCallback(
    async (url: string) => {
      const cleaned = url.trim().replace(/\/+$/, '');
      if (cleaned) {
        await tokenStorage.setApiUrl(cleaned);
        setCustomApiUrl(cleaned);
      } else {
        await tokenStorage.removeApiUrl();
        setCustomApiUrl(null);
      }
      setApiBaseUrl(getApiBaseUrl());
      showToast(cleaned ? 'Server URL saved' : 'Reset to default server URL', 'info');
    },
    [showToast]
  );

  // Fast Login: 1 single HTTP round-trip returns token + user + settings + orders + products + users
  const login = useCallback(
    async (email: string, password: string) => {
      modeVersionRef.current += 1;
      localDb.setMode('live');
      setApiTestMode(false);
      isTestModeRef.current = false;
      setIsTestMode(false);
      await tokenStorage.setTestMode(false);

      const res = await api.login(email, password);
      const normalizedSettings = normalizeSettings(res.settings);
      setApiAuthToken(res.token);
      await Promise.all([
        tokenStorage.setToken(res.token),
        localDb.saveFullSyncSnapshot({
          user: res.user,
          settings: normalizedSettings,
          health: res.health,
          orders: res.orders || [],
          products: res.products || [],
          users: res.users,
          syncedAt: res.syncedAt || new Date().toISOString(),
        }),
      ]);

      setUser(res.user);
      setSettings(normalizedSettings);
      setHealth(res.health);
      setOrders(res.orders || []);
      setDrafts([]);
      setHasLoadedOrders(true);
      setOrdersError(null);
      setProducts(res.products || []);
      setHasLoadedProducts(true);
      setProductsError(null);
      if (res.users) setUsers(res.users);
      setSteadfastBalance(null);
      setLastSyncedAt(res.syncedAt || new Date().toISOString());
      setPendingSyncCount(0);
      showToast(`Welcome, ${res.user.name}`, 'success');
    },
    [showToast]
  );

  const enterTestMode = useCallback(async () => {
    modeVersionRef.current += 1;
    setIsSyncing(false);
    localDb.setMode('test');
    setApiTestMode(true);
    isTestModeRef.current = true;
    setIsTestMode(true);
    await tokenStorage.setTestMode(true);

    const snap = await hydrateOrSeedTestDb();
    setUser(snap.user);
    setSettings(normalizeSettings(snap.settings));
    setHealth(snap.health);
    setOrders(snap.orders);
    setDrafts(snap.drafts || []);
    setHasLoadedOrders(true);
    setOrdersError(null);
    setProducts(snap.products);
    setHasLoadedProducts(true);
    setProductsError(null);
    setUsers(snap.users);
    setSteadfastBalance(null);
    setLastSyncedAt(snap.lastSyncedAt);
    setPendingSyncCount(0);
    showToast('Test Mode ON · Isolated local SQLite DB', 'success');
  }, [showToast]);

  const exitTestMode = useCallback(async () => {
    modeVersionRef.current += 1;
    setIsSyncing(false);
    localDb.setMode('live');
    setApiTestMode(false);
    isTestModeRef.current = false;
    setIsTestMode(false);
    await tokenStorage.setTestMode(false);

    const [storedToken, cached] = await Promise.all([
      tokenStorage.getToken().catch(() => null),
      localDb.hydrateSnapshot().catch(() => null),
    ]);

    setSteadfastBalance(null);

    if (storedToken && cached?.user) {
      setApiAuthToken(storedToken);
      setUser(cached.user);
      setSettings(normalizeSettings(cached.settings));
      setHealth(cached.health);
      setOrders(cached.orders);
      setDrafts(cached.drafts || []);
      setHasLoadedOrders(true);
      setOrdersError(null);
      setProducts(cached.products);
      setHasLoadedProducts(true);
      setProductsError(null);
      setUsers(cached.users);
      setLastSyncedAt(cached.lastSyncedAt);
      setPendingSyncCount(cached.pendingSyncCount);
      showToast('Returned to Live Mode', 'info');
      void syncNow({ silent: true });
      return;
    }

    setApiAuthToken(storedToken || null);
    setUser(null);
    setSettings(DEFAULT_CLIENT_SETTINGS);
    setHealth(null);
    setOrders([]);
    setDrafts([]);
    setHasLoadedOrders(false);
    setOrdersError(null);
    setProducts([]);
    setHasLoadedProducts(false);
    setProductsError(null);
    setUsers([]);
    setLastSyncedAt(null);
    setPendingSyncCount(0);
    showToast('Exited Test Mode', 'info');
  }, [showToast, syncNow]);

  const resetTestData = useCallback(async () => {
    if (!isTestModeRef.current) return;
    const snap = await resetTestDatabase();
    setUser(snap.user);
    setSettings(normalizeSettings(snap.settings));
    setHealth(snap.health);
    setOrders(snap.orders);
    setDrafts(snap.drafts || []);
    setHasLoadedOrders(true);
    setOrdersError(null);
    setProducts(snap.products);
    setHasLoadedProducts(true);
    setProductsError(null);
    setUsers(snap.users);
    setSteadfastBalance(null);
    setLastSyncedAt(snap.lastSyncedAt);
    setPendingSyncCount(0);
    showToast('Test SQLite database reset to sample data', 'success');
  }, [showToast]);

  const logout = useCallback(async () => {
    if (isTestModeRef.current) {
      await exitTestMode();
      return;
    }
    await clearSessionState();
    showToast('Signed out', 'info');
  }, [clearSessionState, exitTestMode, showToast]);

  // --- LOCAL-ONLY DRAFT WORKFLOW (NOT POSTED TO PRODUCTION DB UNTIL VERIFIED) ---

  const createDraftsLocal = useCallback(async (inputs: CreateOrderInput[]): Promise<Order[]> => {
    const currentUser = userRef.current;
    const currentSettings = settingsRef.current;
    const now = new Date().toISOString();

    const createdDrafts: Order[] = inputs.map((item) => {
      const id = item._id || generateClientObjectId();
      const invoice =
        (item.invoice || '').trim().replace(/[^a-zA-Z0-9_-]/g, '') ||
        generateInvoiceId(currentSettings.invoicePrefix || 'ORD');

      return {
        _id: id,
        invoice,
        recipient_name: item.recipient_name.trim(),
        recipient_phone: item.recipient_phone.trim(),
        alternative_phone: item.alternative_phone?.trim() || undefined,
        recipient_email: item.recipient_email?.trim() || undefined,
        recipient_address: item.recipient_address.trim(),
        cod_amount: Number(item.cod_amount || 0),
        ...(item.weight !== undefined
          ? { weight: normalizeWeightValue(item.weight, currentSettings.defaultOrderWeight) }
          : {}),
        delivery_type: item.delivery_type === 1 ? 1 : 0,
        exchange: Boolean(item.exchange),
        products: item.products || [],
        manualProductText: (item.manualProductText || '').trim(),
        note: (item.note || '').trim(),
        rawInput: item.rawInput,
        source: item.source || 'other',
        status: 'draft',
        consignment_id: null,
        tracking_code: null,
        tracking_link: null,
        delivery_status: null,
        service_alert: null,
        placedAt: null,
        placedBy: null,
        placedByName: null,
        createdBy: currentUser?._id || '',
        createdByName: currentUser?.name || '',
        createdAt: item.createdAt || now,
        updatedAt: now,
      };
    });

    await localDb.upsertDrafts(createdDrafts);
    setDrafts((prev) => [...createdDrafts, ...prev]);
    return createdDrafts;
  }, []);

  const updateDraftLocal = useCallback(
    async (payload: UpdateOrderInput): Promise<Order | null> => {
      const existing =
        draftsRef.current.find((d) => d._id === payload.id) ||
        (await localDb.getDraftById(payload.id));
      if (!existing) return null;

      const updated: Order = {
        ...existing,
        ...(payload.invoice !== undefined ? { invoice: payload.invoice } : {}),
        ...(payload.recipient_name !== undefined
          ? { recipient_name: payload.recipient_name }
          : {}),
        ...(payload.recipient_phone !== undefined
          ? { recipient_phone: payload.recipient_phone }
          : {}),
        ...(payload.alternative_phone !== undefined
          ? { alternative_phone: payload.alternative_phone }
          : {}),
        ...(payload.recipient_email !== undefined
          ? { recipient_email: payload.recipient_email }
          : {}),
        ...(payload.recipient_address !== undefined
          ? { recipient_address: payload.recipient_address }
          : {}),
        ...(payload.cod_amount !== undefined ? { cod_amount: payload.cod_amount } : {}),
        ...(payload.weight !== undefined
          ? { weight: normalizeWeightValue(payload.weight, settingsRef.current.defaultOrderWeight) }
          : {}),
        ...(payload.delivery_type !== undefined
          ? { delivery_type: payload.delivery_type }
          : {}),
        ...(payload.exchange !== undefined ? { exchange: payload.exchange } : {}),
        ...(payload.products !== undefined ? { products: payload.products } : {}),
        ...(payload.manualProductText !== undefined
          ? { manualProductText: payload.manualProductText }
          : {}),
        ...(payload.note !== undefined ? { note: payload.note } : {}),
        ...(payload.source !== undefined ? { source: payload.source } : {}),
        status: 'draft',
        updatedAt: new Date().toISOString(),
      };

      await localDb.upsertDrafts([updated]);
      setDrafts((prev) => prev.map((d) => (d._id === updated._id ? updated : d)));
      return updated;
    },
    []
  );

  const deleteDraftLocal = useCallback(async (id: string): Promise<void> => {
    await localDb.deleteDraft(id);
    setDrafts((prev) => prev.filter((d) => d._id !== id));
  }, []);

  // --- ZERO-LATENCY LOCAL-FIRST MUTATIONS ---

  const createOrdersLocal = useCallback(
    async (inputs: CreateOrderInput[]): Promise<Order[]> => {
      const currentUser = userRef.current;
      const currentSettings = settingsRef.current;
      const now = new Date().toISOString();

      const createdOrders: Order[] = inputs.map((item) => {
        const id = item._id || generateClientObjectId();
        const invoice =
          (item.invoice || '').trim().replace(/[^a-zA-Z0-9_-]/g, '') ||
          generateInvoiceId(currentSettings.invoicePrefix || 'ORD');

        const resolvedWeight = normalizeWeightValue(
          item.weight,
          currentSettings.defaultOrderWeight
        );

        return {
          _id: id,
          invoice,
          recipient_name: item.recipient_name.trim(),
          recipient_phone: item.recipient_phone.trim(),
          alternative_phone: item.alternative_phone?.trim() || undefined,
          recipient_email: item.recipient_email?.trim() || undefined,
          recipient_address: item.recipient_address.trim(),
          cod_amount: Number(item.cod_amount || 0),
          weight: resolvedWeight,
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
          createdBy: currentUser?._id || '',
          createdByName: currentUser?.name || '',
          createdAt: item.createdAt || now,
          updatedAt: now,
        };
      });

      // 1. Write immediately to local SQLite DB + React state (0ms UX)
      await localDb.upsertOrders(createdOrders);
      const nextCount = ordersRef.current.length + createdOrders.length;
      setOrders((prev) => [...createdOrders, ...prev]);
      setHasLoadedOrders(true);

      // 2. In Test Mode, keep everything 100% local in Test SQLite DB (no sync queue)
      if (isTestModeRef.current) {
        updateTestHealthCounts({ orders: nextCount });
        return createdOrders;
      }

      // 3. Queue sync to production MongoDB in background
      await localDb.enqueueSync('order_create', {
        orders: createdOrders.map((o) => ({
          _id: o._id,
          invoice: o.invoice,
          recipient_name: o.recipient_name,
          recipient_phone: o.recipient_phone,
          alternative_phone: o.alternative_phone,
          recipient_email: o.recipient_email,
          recipient_address: o.recipient_address,
          cod_amount: o.cod_amount,
          weight: o.weight,
          delivery_type: o.delivery_type,
          exchange: o.exchange,
          products: o.products,
          manualProductText: o.manualProductText,
          note: o.note,
          rawInput: o.rawInput,
          source: o.source,
          createdAt: o.createdAt,
        })),
      });
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();

      return createdOrders;
    },
    [triggerBackgroundSync, updateTestHealthCounts]
  );

  const verifyDraftToOrder = useCallback(
    async (id: string): Promise<Order | null> => {
      const target =
        draftsRef.current.find((d) => d._id === id) || (await localDb.getDraftById(id));
      if (!target) return null;

      const [submitted] = await createOrdersLocal([
        {
          _id: target._id,
          invoice: target.invoice,
          recipient_name: target.recipient_name,
          recipient_phone: target.recipient_phone,
          alternative_phone: target.alternative_phone,
          recipient_email: target.recipient_email,
          recipient_address: target.recipient_address,
          cod_amount: target.cod_amount,
          weight: target.weight,
          delivery_type: target.delivery_type,
          exchange: target.exchange,
          products: target.products,
          manualProductText: target.manualProductText,
          note: target.note,
          rawInput: target.rawInput,
          source: target.source,
          createdAt: new Date().toISOString(),
        },
      ]);

      await localDb.deleteDraft(id);
      setDrafts((prev) => prev.filter((d) => d._id !== id));
      return submitted || null;
    },
    [createOrdersLocal]
  );

  const verifyAllDrafts = useCallback(async (): Promise<Order[]> => {
    const list = draftsRef.current;
    if (list.length === 0) return [];
    const now = new Date().toISOString();
    const submitted = await createOrdersLocal(
      list.map((d) => ({
        _id: d._id,
        invoice: d.invoice,
        recipient_name: d.recipient_name,
        recipient_phone: d.recipient_phone,
        alternative_phone: d.alternative_phone,
        recipient_email: d.recipient_email,
        recipient_address: d.recipient_address,
        cod_amount: d.cod_amount,
        weight: d.weight,
        delivery_type: d.delivery_type,
        exchange: d.exchange,
        products: d.products,
        manualProductText: d.manualProductText,
        note: d.note,
        rawInput: d.rawInput,
        source: d.source,
        createdAt: now,
      }))
    );
    await localDb.clearDrafts();
    setDrafts([]);
    return submitted;
  }, [createOrdersLocal]);

  const updateOrderLocal = useCallback(
    async (payload: UpdateOrderInput): Promise<Order | null> => {
      const existing =
        ordersRef.current.find((o) => o._id === payload.id) ||
        (await localDb.getOrderById(payload.id));
      if (!existing) return null;

      const updated: Order = {
        ...existing,
        ...(payload.invoice !== undefined ? { invoice: payload.invoice } : {}),
        ...(payload.recipient_name !== undefined
          ? { recipient_name: payload.recipient_name }
          : {}),
        ...(payload.recipient_phone !== undefined
          ? { recipient_phone: payload.recipient_phone }
          : {}),
        ...(payload.alternative_phone !== undefined
          ? { alternative_phone: payload.alternative_phone }
          : {}),
        ...(payload.recipient_email !== undefined
          ? { recipient_email: payload.recipient_email }
          : {}),
        ...(payload.recipient_address !== undefined
          ? { recipient_address: payload.recipient_address }
          : {}),
        ...(payload.cod_amount !== undefined ? { cod_amount: payload.cod_amount } : {}),
        ...(payload.weight !== undefined
          ? { weight: normalizeWeightValue(payload.weight, settingsRef.current.defaultOrderWeight) }
          : {}),
        ...(payload.delivery_type !== undefined
          ? { delivery_type: payload.delivery_type }
          : {}),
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
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));

      if (isTestModeRef.current) {
        return updated;
      }

      await localDb.enqueueSync('order_update', payload);
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();

      return updated;
    },
    [triggerBackgroundSync]
  );

  const deleteOrderLocal = useCallback(
    async (id: string): Promise<void> => {
      await localDb.deleteOrder(id);
      const nextCount = Math.max(0, ordersRef.current.length - 1);
      setOrders((prev) => prev.filter((o) => o._id !== id));

      if (isTestModeRef.current) {
        updateTestHealthCounts({ orders: nextCount });
        return;
      }

      await localDb.enqueueSync('order_delete', { id });
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();
    },
    [triggerBackgroundSync, updateTestHealthCounts]
  );

  const upsertOrdersCache = useCallback(async (incoming: Order[]) => {
    if (incoming.length === 0) return;
    await localDb.upsertOrders(incoming);
    const map = new Map(incoming.map((o) => [o._id, o]));
    setOrders((prev) => {
      const updated = prev.map((o) => map.get(o._id) || o);
      for (const o of incoming) {
        if (!prev.some((p) => p._id === o._id)) {
          updated.unshift(o);
        }
      }
      return updated;
    });
  }, []);

  const createProductLocal = useCallback(
    async (payload: CreateProductInput): Promise<Product> => {
      const now = new Date().toISOString();
      const product: Product = {
        _id: payload._id || generateClientObjectId(),
        name: payload.name.trim(),
        sku: payload.sku.trim() || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
        price: Number(payload.price || 0),
        category: payload.category.trim() || 'General',
        active: payload.active !== false,
        createdAt: payload.createdAt || now,
        updatedAt: now,
      };

      await localDb.upsertProduct(product);
      const nextCount = productsRef.current.length + 1;
      setProducts((prev) => [product, ...prev]);
      setHasLoadedProducts(true);

      if (isTestModeRef.current) {
        updateTestHealthCounts({ products: nextCount });
        return product;
      }

      await localDb.enqueueSync('product_create', {
        _id: product._id,
        name: product.name,
        sku: product.sku,
        price: product.price,
        category: product.category,
        active: product.active,
        createdAt: product.createdAt,
      });
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();

      return product;
    },
    [triggerBackgroundSync, updateTestHealthCounts]
  );

  const updateProductLocal = useCallback(
    async (payload: UpdateProductInput): Promise<Product | null> => {
      const existing = productsRef.current.find((p) => p._id === payload.id);
      if (!existing) return null;

      const updated: Product = {
        ...existing,
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.sku !== undefined ? { sku: payload.sku } : {}),
        ...(payload.price !== undefined ? { price: payload.price } : {}),
        ...(payload.category !== undefined ? { category: payload.category } : {}),
        ...(payload.active !== undefined ? { active: payload.active } : {}),
        updatedAt: new Date().toISOString(),
      };

      await localDb.upsertProduct(updated);
      setProducts((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));

      if (isTestModeRef.current) {
        return updated;
      }

      await localDb.enqueueSync('product_update', payload);
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();

      return updated;
    },
    [triggerBackgroundSync]
  );

  const deleteProductLocal = useCallback(
    async (id: string): Promise<void> => {
      await localDb.deleteProduct(id);
      const nextCount = Math.max(0, productsRef.current.length - 1);
      setProducts((prev) => prev.filter((p) => p._id !== id));

      if (isTestModeRef.current) {
        updateTestHealthCounts({ products: nextCount });
        return;
      }

      await localDb.enqueueSync('product_delete', { id });
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();
    },
    [triggerBackgroundSync, updateTestHealthCounts]
  );

  const upsertUserCache = useCallback(
    async (u: User) => {
      await localDb.upsertUser(u);
      const exists = usersRef.current.some((x) => x._id === u._id);
      const nextCount = exists ? usersRef.current.length : usersRef.current.length + 1;
      setUsers((prev) => {
        const found = prev.some((x) => x._id === u._id);
        return found ? prev.map((x) => (x._id === u._id ? u : x)) : [u, ...prev];
      });
      updateTestHealthCounts({ users: nextCount });
    },
    [updateTestHealthCounts]
  );

  const deleteUserCache = useCallback(
    async (id: string) => {
      await localDb.deleteUser(id);
      const nextCount = Math.max(0, usersRef.current.length - 1);
      setUsers((prev) => prev.filter((x) => x._id !== id));
      updateTestHealthCounts({ users: nextCount });
    },
    [updateTestHealthCounts]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<AppSettings> => {
      const next: AppSettings = normalizeSettings({
        ...settingsRef.current,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      next.hasSteadfastCredentials = isTestModeRef.current
        ? true
        : Boolean(next.steadfastApiKey?.trim() && next.steadfastSecretKey?.trim());

      setSettings(next);
      await localDb.saveSessionMeta({ settings: next });

      if (isTestModeRef.current) {
        return next;
      }

      await localDb.enqueueSync('settings_update', patch);
      setPendingSyncCount((c) => c + 1);
      triggerBackgroundSync();

      return next;
    },
    [triggerBackgroundSync]
  );

  const contextValue = useMemo<AppContextValue>(
    () => ({
      user,
      isAdmin: isTestMode || user?.role === 'admin',
      isTestMode,
      isBooting,
      settings,
      health,
      products,
      orders,
      drafts,
      users,
      loadingOrders,
      hasLoadedOrders,
      ordersError,
      loadingProducts,
      hasLoadedProducts,
      productsError,
      steadfastBalance,
      loadingBalance,
      apiBaseUrl,
      isSyncing,
      pendingSyncCount,
      lastSyncedAt,
      login,
      logout,
      enterTestMode,
      exitTestMode,
      resetTestData,
      saveApiUrl,
      syncNow,
      refreshAll,
      refreshOrders,
      refreshProducts,
      refreshUsers,
      refreshSettings,
      refreshHealth,
      refreshBalance,
      createDraftsLocal,
      updateDraftLocal,
      deleteDraftLocal,
      verifyDraftToOrder,
      verifyAllDrafts,
      createOrdersLocal,
      updateOrderLocal,
      deleteOrderLocal,
      upsertOrdersCache,
      createProductLocal,
      updateProductLocal,
      deleteProductLocal,
      upsertUserCache,
      deleteUserCache,
      updateSettings,
      showToast,
    }),
    [
      user,
      isTestMode,
      isBooting,
      settings,
      health,
      products,
      orders,
      drafts,
      users,
      loadingOrders,
      hasLoadedOrders,
      ordersError,
      loadingProducts,
      hasLoadedProducts,
      productsError,
      steadfastBalance,
      loadingBalance,
      apiBaseUrl,
      isSyncing,
      pendingSyncCount,
      lastSyncedAt,
      login,
      logout,
      enterTestMode,
      exitTestMode,
      resetTestData,
      saveApiUrl,
      syncNow,
      refreshAll,
      refreshOrders,
      refreshProducts,
      refreshUsers,
      refreshSettings,
      refreshHealth,
      refreshBalance,
      createDraftsLocal,
      updateDraftLocal,
      deleteDraftLocal,
      verifyDraftToOrder,
      verifyAllDrafts,
      createOrdersLocal,
      updateOrderLocal,
      deleteOrderLocal,
      upsertOrdersCache,
      createProductLocal,
      updateProductLocal,
      deleteProductLocal,
      upsertUserCache,
      deleteUserCache,
      updateSettings,
      showToast,
    ]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      <ToastOverlay register={registerToastHandler} />
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = use(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  toastWrap: {
    position: 'absolute',
    left: SteadfastTheme.space.lg,
    right: SteadfastTheme.space.lg,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SteadfastTheme.space.sm,
    backgroundColor: SteadfastTheme.primaryDeep,
    paddingHorizontal: SteadfastTheme.space.lg,
    paddingVertical: 12,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    maxWidth: 440,
    boxShadow: SteadfastTheme.shadows.toast,
  },
  toastSuccess: {
    backgroundColor: SteadfastTheme.primaryDark,
  },
  toastError: {
    backgroundColor: SteadfastTheme.error,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    flexShrink: 1,
  },
});
