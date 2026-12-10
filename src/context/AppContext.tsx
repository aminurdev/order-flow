import { MaterialIcons } from '@expo/vector-icons';
import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
} from 'react-native-reanimated';
import { GoogleTheme } from '@/constants/google-theme';
import { api, setApiAuthToken } from '@/services/api';
import { tokenStorage } from '@/services/token-storage';
import {
  AppSettings,
  DatabaseHealth,
  Order,
  Product,
  User,
} from '@/types/models';

interface ToastState {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

interface AppContextValue {
  user: User | null;
  isAdmin: boolean;
  isBooting: boolean;
  settings: AppSettings;
  health: DatabaseHealth | null;
  products: Product[];
  orders: Order[];
  loadingOrders: boolean;
  hasLoadedOrders: boolean;
  ordersError: string | null;
  loadingProducts: boolean;
  hasLoadedProducts: boolean;
  productsError: string | null;
  steadfastBalance: number | null;
  loadingBalance: boolean;

  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  refreshProducts: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshBalance: () => Promise<void>;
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
  autoCalculateCodFromProducts: true,
  defaultDeliveryCharge: 0,
  invoicePrefix: 'ORD',
  steadfastBaseUrl: 'https://portal.packzy.com/api/v1',
  hasSteadfastCredentials: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isBooting, setIsBooting] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [health, setHealth] = useState<DatabaseHealth | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [hasLoadedProducts, setHasLoadedProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [steadfastBalance, setSteadfastBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (message: string, type: 'info' | 'success' | 'error' = 'info') => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast({ id: Date.now(), message, type });
      toastTimer.current = setTimeout(() => {
        setToast(null);
      }, 3000);
    },
    []
  );

  const refreshOrders = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const list = await api.listOrders();
      setOrders(list);
      setHasLoadedOrders(true);
    } catch (err: any) {
      const msg = err?.message || 'Could not load orders';
      setOrdersError(msg);
      showToast(msg, 'error');
    } finally {
      setLoadingOrders(false);
    }
  }, [showToast]);

  const refreshProducts = useCallback(async () => {
    setLoadingProducts(true);
    setProductsError(null);
    try {
      const list = await api.listProducts();
      setProducts(list);
      setHasLoadedProducts(true);
    } catch (err: any) {
      const msg = err?.message || 'Could not load products';
      setProductsError(msg);
      showToast(msg, 'error');
    } finally {
      setLoadingProducts(false);
    }
  }, [showToast]);

  const refreshSettings = useCallback(async () => {
    try {
      const next = await api.getSettings();
      setSettings(next);
    } catch {
      // Ignore silent refresh errors
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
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
    await Promise.all([refreshOrders(), refreshProducts(), refreshSettings(), refreshHealth()]);
  }, [refreshOrders, refreshProducts, refreshSettings, refreshHealth]);

  // Gate initial UI on persisted token hydration (expo-data-fetching)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const storedToken = await tokenStorage.getToken();
        if (storedToken) {
          setApiAuthToken(storedToken);
          const session = await api.getSession();
          if (!active) return;
          setUser(session.user);
          setSettings(session.settings);
          setHealth(session.health);

          const [orderList, productList] = await Promise.all([
            api.listOrders().catch((e) => {
              if (active) setOrdersError(e?.message || 'Could not load orders');
              return null;
            }),
            api.listProducts().catch((e) => {
              if (active) setProductsError(e?.message || 'Could not load products');
              return null;
            }),
          ]);
          if (!active) return;
          if (orderList) {
            setOrders(orderList);
            setHasLoadedOrders(true);
          }
          if (productList) {
            setProducts(productList);
            setHasLoadedProducts(true);
          }
        } else {
          const h = await api.getHealth().catch(() => null);
          if (active && h) setHealth(h);
        }
      } catch {
        setApiAuthToken(null);
        await tokenStorage.removeToken().catch(() => {});
      } finally {
        if (active) setIsBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      setApiAuthToken(res.token);
      await tokenStorage.setToken(res.token);
      setUser(res.user);
      setSettings(res.settings);
      setHealth(res.health);

      const [orderList, productList] = await Promise.all([
        api.listOrders().catch(() => []),
        api.listProducts().catch(() => []),
      ]);
      setOrders(orderList);
      setHasLoadedOrders(true);
      setProducts(productList);
      setHasLoadedProducts(true);
      showToast(`Welcome, ${res.user.name}`, 'success');
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    setApiAuthToken(null);
    await tokenStorage.removeToken();
    setUser(null);
    setOrders([]);
    setHasLoadedOrders(false);
    setProducts([]);
    setHasLoadedProducts(false);
    setSteadfastBalance(null);
    showToast('Signed out', 'info');
  }, [showToast]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await api.updateSettings(patch);
    setSettings(next);
    return next;
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        isAdmin: user?.role === 'admin',
        isBooting,
        settings,
        health,
        products,
        orders,
        loadingOrders,
        hasLoadedOrders,
        ordersError,
        loadingProducts,
        hasLoadedProducts,
        productsError,
        steadfastBalance,
        loadingBalance,
        login,
        logout,
        refreshAll,
        refreshOrders,
        refreshProducts,
        refreshSettings,
        refreshHealth,
        refreshBalance,
        updateSettings,
        showToast,
      }}
    >
      {children}
      {toast ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <Animated.View
            key={toast.id}
            entering={FadeInDown.duration(GoogleTheme.motion.fast).reduceMotion(
              ReduceMotion.System
            )}
            exiting={FadeOutDown.duration(GoogleTheme.motion.fast).reduceMotion(
              ReduceMotion.System
            )}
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
      ) : null}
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
    bottom: 88,
    left: GoogleTheme.space.lg,
    right: GoogleTheme.space.lg,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GoogleTheme.space.sm,
    backgroundColor: GoogleTheme.onSurface,
    paddingHorizontal: GoogleTheme.space.lg,
    paddingVertical: GoogleTheme.space.md,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    maxWidth: 440,
    boxShadow: GoogleTheme.shadows.toast,
  },
  toastSuccess: {
    backgroundColor: GoogleTheme.success,
  },
  toastError: {
    backgroundColor: GoogleTheme.error,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
});
