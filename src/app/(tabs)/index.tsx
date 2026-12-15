import {
  SButton,
  SConfirmModal,
  SEmptyState,
  SFilterPill,
  SInlineError,
  SModalSheet,
  SPressableScale,
  SSkeleton,
  SSkeletonGroup,
  SStatusBadge,
  SteadfastLogoMark,
  triggerHaptic,
} from '@/components/steadfast-ui';
import {
  formatBDT,
  formatRelativeTime,
  getDeliveryStatusMeta,
  SteadfastTheme,
} from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { Order } from '@/types/models';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type SortMode = 'newest' | 'cod_desc';
type OrderTab = 'pending' | 'submitted';

const BULK_BAR_ENTER = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

interface OrderCardProps {
  item: Order;
  currentUserId?: string;
  isAdmin: boolean;
  isTestMode: boolean;
  defaultWeight: number;
  nowTick: number;
  bulkMode: boolean;
  canBulkSelect: boolean;
  isSelected: boolean;
  busyOrderId: string | null;
  onPress: (order: Order) => void;
  onLongPress: (order: Order) => void;
  onCall: (phone: string) => void;
  onCopy: (text: string, label: string) => void;
  onQuickPlace: (order: Order) => void;
  onQuickDelete: (order: Order) => void;
  onQuickSync: (order: Order) => void;
}

const OrderCard = memo(function OrderCard({
  item,
  currentUserId,
  isAdmin,
  isTestMode,
  defaultWeight,
  nowTick,
  bulkMode,
  canBulkSelect,
  isSelected,
  busyOrderId,
  onPress,
  onLongPress,
  onCall,
  onCopy,
  onQuickPlace,
  onQuickDelete,
  onQuickSync,
}: OrderCardProps) {
  const isPlaced = item.status === 'placed';
  const isOwner = Boolean(currentUserId && item.createdBy === currentUserId);
  const canEditOrder = isTestMode || isAdmin || (!isPlaced && isOwner);
  const canDeleteOrder = isTestMode || (!isPlaced && (isAdmin || isOwner));
  const weightVal = item.weight ?? defaultWeight;

  const meta = isPlaced
    ? getDeliveryStatusMeta(item.delivery_status || 'in_review')
    : getDeliveryStatusMeta(null);
  const isBusy = busyOrderId === item._id;

  const itemSummary = [
    ...item.products.map((p) => (p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name)),
    item.manualProductText?.trim(),
  ]
    .filter(Boolean)
    .join(', ');

  const addedByLabel = isOwner ? 'You' : item.createdByName || 'Staff';
  const addedAgo = formatRelativeTime(item.createdAt, nowTick);

  const statusIcon = meta.icon as keyof typeof MaterialIcons.glyphMap;

  return (
    <Pressable
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress(item)}
      style={({ pressed }) => [
        styles.orderCard,
        isSelected && styles.orderCardSelected,
        pressed && styles.orderCardPressed,
      ]}
    >
      {/* Header Row: Status Icon Tile + Customer/Code on Left, COD + Status Pill on Right */}
      <View style={styles.cardHeader}>
        {bulkMode ? (
          <View style={styles.bulkCheckWrap}>
            <MaterialIcons
              name={
                !canBulkSelect
                  ? 'lock-outline'
                  : isSelected
                    ? 'check-box'
                    : 'check-box-outline-blank'
              }
              size={22}
              color={
                !canBulkSelect
                  ? SteadfastTheme.muted
                  : isSelected
                    ? SteadfastTheme.primary
                    : SteadfastTheme.outline
              }
            />
          </View>
        ) : (
          <View
            style={[
              styles.statusIconTile,
              { backgroundColor: meta.bg, borderColor: meta.border },
            ]}
          >
            <MaterialIcons name={statusIcon} size={19} color={meta.color} />
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={styles.customerName} numberOfLines={1}>
            {item.recipient_name}
          </Text>
          <View style={styles.codeRow}>
            <MaterialIcons name="person-outline" size={12} color={SteadfastTheme.muted} />
            <Text style={styles.codeText} numberOfLines={1}>
              {addedByLabel}
              {addedAgo ? ` · ${addedAgo}` : ''} · {weightVal} kg
            </Text>
          </View>
        </View>

        <View style={styles.codBlock}>
          <Text style={[styles.codVal, SteadfastTheme.tabularNums]}>
            {formatBDT(item.cod_amount)}
          </Text>
          <SStatusBadge
            label={meta.shortLabel}
            color={meta.color}
            bg={meta.bg}
            border={meta.border}
          />
        </View>
      </View>

      {/* Clean Icon-Led Details Surface */}
      <View style={styles.detailsSurface}>
        {/* Phone + Quick Call / Copy */}
        <View style={styles.detailRow}>
          <View style={[styles.detailIconBadge, { backgroundColor: SteadfastTheme.primaryContainer }]}>
            <MaterialIcons name="call" size={13} color={SteadfastTheme.primaryDark} />
          </View>
          <Text style={[styles.phoneText, SteadfastTheme.tabularNums]} numberOfLines={1}>
            {item.recipient_phone}
          </Text>
          {!bulkMode ? (
            <View style={styles.miniIconActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Call ${item.recipient_name}`}
                onPress={(e) => {
                  e.stopPropagation();
                  onCall(item.recipient_phone);
                }}
                style={({ pressed }) => [
                  styles.mintCircleBtn,
                  pressed && { opacity: 0.72 },
                ]}
                hitSlop={6}
              >
                <MaterialIcons name="call" size={14} color={SteadfastTheme.primaryDark} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy phone"
                onPress={(e) => {
                  e.stopPropagation();
                  onCopy(item.recipient_phone, 'Phone');
                }}
                style={({ pressed }) => [
                  styles.neutralCircleBtn,
                  pressed && { opacity: 0.72 },
                ]}
                hitSlop={6}
              >
                <MaterialIcons name="content-copy" size={13} color={SteadfastTheme.onSurfaceVariant} />
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Address */}
        <View style={styles.detailRow}>
          <View style={[styles.detailIconBadge, { backgroundColor: SteadfastTheme.infoContainer }]}>
            <MaterialIcons name="location-on" size={13} color={SteadfastTheme.info} />
          </View>
          <Text style={styles.addressText} numberOfLines={2}>
            {item.recipient_address}
          </Text>
        </View>

        {/* Products / Items (if any) */}
        {itemSummary ? (
          <View style={styles.detailRow}>
            <View style={[styles.detailIconBadge, { backgroundColor: SteadfastTheme.warningContainer }]}>
              <MaterialIcons name="inventory-2" size={13} color={SteadfastTheme.warning} />
            </View>
            <Text style={styles.itemSummaryText} numberOfLines={1}>
              {itemSummary}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom One-Tap Action Strip (hidden in bulk selection mode) */}
      {!bulkMode ? (
        <View style={styles.cardFooter}>
          {!isPlaced && isAdmin ? (
            <>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickDelete(item);
                }}
                style={({ pressed }) => [
                  styles.footerDangerIconBtn,
                  pressed && { opacity: 0.78 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Delete order"
              >
                <MaterialIcons name="delete-outline" size={17} color={SteadfastTheme.error} />
              </Pressable>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onPress(item);
                }}
                style={({ pressed }) => [
                  styles.footerMintBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <MaterialIcons name="edit" size={15} color={SteadfastTheme.onPrimaryContainer} />
                <Text style={styles.footerMintText}>Edit</Text>
              </Pressable>
              <Pressable
                disabled={isBusy}
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickPlace(item);
                }}
                style={({ pressed }) => [
                  styles.footerPrimaryBtn,
                  pressed && { opacity: 0.85 },
                  isBusy && { opacity: 0.6 },
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <MaterialIcons name="send" size={14} color="#FFFFFF" />
                )}
                <Text style={styles.footerPrimaryText}>
                  {isBusy ? 'Sending…' : 'Send to SteadFast'}
                </Text>
              </Pressable>
            </>
          ) : isPlaced ? (
            <>
              {isTestMode ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onQuickDelete(item);
                  }}
                  style={({ pressed }) => [
                    styles.footerDangerIconBtn,
                    pressed && { opacity: 0.78 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Delete order"
                >
                  <MaterialIcons name="delete-outline" size={17} color={SteadfastTheme.error} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onCopy(item.invoice, 'Invoice');
                }}
                style={({ pressed }) => [
                  styles.footerMintBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <MaterialIcons name="receipt-long" size={14} color={SteadfastTheme.onPrimaryContainer} />
                <Text style={styles.footerMintText}>Copy Invoice</Text>
              </Pressable>
              <Pressable
                disabled={isBusy}
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickSync(item);
                }}
                style={({ pressed }) => [
                  styles.footerOutlineBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color={SteadfastTheme.primaryDark} />
                ) : (
                  <MaterialIcons name="sync" size={15} color={SteadfastTheme.primaryDark} />
                )}
                <Text style={styles.footerOutlineText}>
                  {isBusy ? 'Syncing…' : 'Refresh'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              {canDeleteOrder ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onQuickDelete(item);
                  }}
                  style={({ pressed }) => [
                    styles.footerDangerIconBtn,
                    pressed && { opacity: 0.78 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Delete order"
                >
                  <MaterialIcons name="delete-outline" size={17} color={SteadfastTheme.error} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onPress(item);
                }}
                style={({ pressed }) => [
                  canEditOrder ? styles.footerMintBtn : styles.footerNeutralBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <MaterialIcons
                  name={canEditOrder ? 'edit' : 'visibility'}
                  size={15}
                  color={canEditOrder ? SteadfastTheme.onPrimaryContainer : SteadfastTheme.onSurfaceVariant}
                />
                <Text
                  style={
                    canEditOrder ? styles.footerMintText : styles.footerNeutralText
                  }
                >
                  {canEditOrder ? 'Edit Order' : 'View Details'}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}
    </Pressable>
  );
});

const OrderCardSkeleton = memo(function OrderCardSkeleton() {
  return (
    <View style={styles.orderCard}>
      <View style={styles.cardHeader}>
        <SSkeleton width={38} height={38} radius={12} />
        <View style={{ flex: 1, gap: 6 }}>
          <SSkeleton width="62%" height={15} radius={6} />
          <SSkeleton width="42%" height={12} radius={5} />
        </View>
        <View style={styles.codBlock}>
          <SSkeleton width={68} height={17} radius={6} />
          <SSkeleton width={64} height={22} radius={999} />
        </View>
      </View>

      <View style={styles.detailsSurface}>
        <View style={styles.detailRow}>
          <SSkeleton width={24} height={24} radius={7} />
          <View style={{ flex: 1 }}>
            <SSkeleton width="48%" height={13} radius={5} />
          </View>
          <View style={styles.miniIconActions}>
            <SSkeleton width={30} height={30} radius={10} />
            <SSkeleton width={30} height={30} radius={10} />
          </View>
        </View>
        <View style={styles.detailRow}>
          <SSkeleton width={24} height={24} radius={7} />
          <View style={{ flex: 1, gap: 5 }}>
            <SSkeleton width="88%" height={12} radius={5} />
            <SSkeleton width="58%" height={12} radius={5} />
          </View>
        </View>
        <View style={styles.detailRow}>
          <SSkeleton width={24} height={24} radius={7} />
          <SSkeleton width="60%" height={12} radius={5} />
        </View>
      </View>

      <View style={styles.cardFooter}>
        <SSkeleton height={35} radius={SteadfastTheme.radius.sm} style={{ flex: 1 }} />
        <SSkeleton height={35} radius={SteadfastTheme.radius.sm} style={{ flex: 1.35 }} />
      </View>
    </View>
  );
});

export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const {
    user,
    isAdmin,
    isTestMode,
    settings,
    orders,
    loadingOrders,
    hasLoadedOrders,
    ordersError,
    steadfastBalance,
    loadingBalance,
    refreshBalance,
    refreshOrders,
    upsertOrdersCache,
    deleteOrderLocal,
    syncNow,
    showToast,
  } = useApp();

  const [orderTab, setOrderTab] = useState<OrderTab>('pending');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Keep relative times ("1 minute ago") fresh every 30s
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [placingBulk, setPlacingBulk] = useState(false);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [balanceRevealed, setBalanceRevealed] = useState(false);
  const [confirmQuickPlaceOrder, setConfirmQuickPlaceOrder] = useState<Order | null>(null);
  const [confirmQuickDeleteOrder, setConfirmQuickDeleteOrder] = useState<Order | null>(null);
  const [confirmBulkPlaceOpen, setConfirmBulkPlaceOpen] = useState(false);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [bulkResults, setBulkResults] = useState<
    | {
      message: string;
      details: {
        invoice: string;
        productSummary?: string;
        status: 'success' | 'error';
        consignment_id?: number | null;
        tracking_code?: string | null;
        error?: string;
      }[];
    }
    | null
  >(null);

  const stats = useMemo(() => {
    let pending = 0;
    let placed = 0;
    let pendingCod = 0;

    for (const o of orders) {
      if (o.status === 'pending') {
        pending++;
        pendingCod += Number(o.cod_amount || 0);
      } else if (o.status === 'placed') {
        placed++;
      }
    }
    return {
      pending,
      placed,
      pendingCod,
    };
  }, [orders]);

  // Home page shows Pending or Submitted (placed to SteadFast) orders
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const targetStatus = orderTab === 'pending' ? 'pending' : 'placed';
    const list = orders.filter((o) => {
      if (o.status !== targetStatus) return false;
      if (!q) return true;
      const prodNames = o.products.map((p) => p.name.toLowerCase()).join(' ');
      return (
        o.recipient_name.toLowerCase().includes(q) ||
        o.recipient_phone.includes(q) ||
        o.recipient_address.toLowerCase().includes(q) ||
        (o.invoice || '').toLowerCase().includes(q) ||
        (o.tracking_code || '').toLowerCase().includes(q) ||
        (o.manualProductText || '').toLowerCase().includes(q) ||
        prodNames.includes(q) ||
        (o.createdByName || '').toLowerCase().includes(q)
      );
    });

    if (sortMode === 'cod_desc') {
      return [...list].sort((a, b) => Number(b.cod_amount) - Number(a.cod_amount));
    }
    return list;
  }, [orders, orderTab, search, sortMode]);

  const canBulkSelectOrder = useCallback(
    (order: Order) => {
      if (orderTab === 'submitted') {
        return order.status === 'placed';
      }
      return order.status === 'pending' && (isAdmin || Boolean(user?._id && order.createdBy === user._id));
    },
    [orderTab, isAdmin, user?._id]
  );

  const selectableVisibleIds = useMemo(
    () => filtered.filter((o) => canBulkSelectOrder(o)).map((o) => o._id),
    [filtered, canBulkSelectOrder]
  );

  const selectedTotalCod = useMemo(() => {
    const idSet = new Set(selectedIds);
    return orders.reduce(
      (sum, o) => (idSet.has(o._id) ? sum + Number(o.cod_amount || 0) : sum),
      0
    );
  }, [orders, selectedIds]);

  const handleChangeTab = useCallback((nextTab: OrderTab) => {
    setOrderTab(nextTab);
    setBulkMode(false);
    setSelectedIds([]);
  }, []);

  const toggleSelect = useCallback((id: string) => {
    triggerHaptic('selection');
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (next.length === 0) {
        setBulkMode(false);
      }
      return next;
    });
  }, []);

  const selectAllVisible = useCallback(() => {
    triggerHaptic('selection');
    if (selectedIds.length === selectableVisibleIds.length && selectableVisibleIds.length > 0) {
      setSelectedIds([]);
      setBulkMode(false);
    } else {
      setSelectedIds(selectableVisibleIds.slice(0, 500));
    }
  }, [selectedIds.length, selectableVisibleIds]);

  const handleCall = useCallback((phone: string) => {
    triggerHaptic('light');
    Linking.openURL(`tel:${phone}`).catch(() => { });
  }, []);

  const handleCopy = useCallback(
    async (value: string, label: string) => {
      await Clipboard.setStringAsync(value).catch(() => { });
      triggerHaptic('light');
      showToast(`${label} copied`, 'info');
    },
    [showToast]
  );

  const handleQuickPlace = useCallback(
    (order: Order) => {
      if (!isAdmin) return;
      setConfirmQuickPlaceOrder(order);
    },
    [isAdmin]
  );

  const executeQuickPlace = useCallback(async () => {
    if (!isAdmin || !confirmQuickPlaceOrder) return;
    const order = confirmQuickPlaceOrder;
    setBusyOrderId(order._id);
    try {
      const res = await api.steadfastPlaceOrder(order._id);
      await upsertOrdersCache([res.data]);
      setConfirmQuickPlaceOrder(null);
      triggerHaptic('success');
      showToast(
        `Submitted · ${res.data.tracking_code || `CN#${res.data.consignment_id}`}`,
        'success'
      );
    } catch (err: any) {
      triggerHaptic('error');
      showToast(err?.message || 'SteadFast placement failed', 'error');
    } finally {
      setBusyOrderId(null);
    }
  }, [isAdmin, confirmQuickPlaceOrder, upsertOrdersCache, showToast]);

  const handleQuickDelete = useCallback(
    (order: Order) => {
      if (!isTestMode && order.status === 'placed') return;
      if (!isTestMode && !isAdmin && (!user?._id || order.createdBy !== user._id)) return;
      setConfirmQuickDeleteOrder(order);
    },
    [isTestMode, isAdmin, user?._id]
  );

  const executeQuickDelete = useCallback(async () => {
    if (!confirmQuickDeleteOrder) return;
    const order = confirmQuickDeleteOrder;
    if (!isTestMode && order.status === 'placed') return;
    setBusyOrderId(order._id);
    try {
      await deleteOrderLocal(order._id);
      setConfirmQuickDeleteOrder(null);
      triggerHaptic('medium');
      showToast('Order deleted', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'error');
    } finally {
      setBusyOrderId(null);
    }
  }, [isTestMode, confirmQuickDeleteOrder, deleteOrderLocal, showToast]);

  const handleQuickSync = useCallback(
    async (order: Order) => {
      if (!order.consignment_id && !order.tracking_code) return;
      setBusyOrderId(order._id);
      try {
        const res = await api.steadfastCheckStatus({
          type: order.consignment_id ? 'cid_with_return' : 'trackingCode',
          value: String(order.consignment_id || order.tracking_code),
          orderId: order._id,
        });
        if (res.order) {
          await upsertOrdersCache([res.order]);
        }
        triggerHaptic('success');
        showToast(`Status: ${getDeliveryStatusMeta(res.delivery_status).label}`, 'success');
      } catch (err: any) {
        showToast(err?.message || 'Could not refresh status', 'error');
      } finally {
        setBusyOrderId(null);
      }
    },
    [upsertOrdersCache, showToast]
  );

  const handleSyncAll = async () => {
    if (!isAdmin || syncingAll) return;
    triggerHaptic('light');
    setSyncingAll(true);
    try {
      const res = await api.steadfastSyncAllStatuses();
      if (res.updatedOrders?.length) {
        await upsertOrdersCache(res.updatedOrders);
      } else {
        void syncNow({ silent: true });
      }
      triggerHaptic('success');
      showToast(res.message, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Sync failed', 'error');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleTapBalance = async () => {
    triggerHaptic('light');
    setBalanceRevealed(true);
    await refreshBalance();
  };

  const cycleSort = () => {
    triggerHaptic('selection');
    setSortMode((prev) => (prev === 'newest' ? 'cod_desc' : 'newest'));
  };

  const handleBulkPlace = () => {
    if (selectedIds.length === 0 || !isAdmin || orderTab !== 'pending') return;
    setConfirmBulkPlaceOpen(true);
  };

  const executeBulkPlace = async () => {
    if (selectedIds.length === 0 || !isAdmin) return;
    setPlacingBulk(true);
    try {
      const res = await api.steadfastBulkPlace(selectedIds);
      if (res.updatedOrders?.length) {
        await upsertOrdersCache(res.updatedOrders);
      } else {
        void syncNow({ silent: true });
      }
      const orderByInvoice = new Map(orders.map((o) => [o.invoice, o]));
      const enrichedDetails = res.details.map((row) => {
        const matched = orderByInvoice.get(row.invoice);
        const productSummary = matched
          ? [
              ...matched.products.map((p) =>
                p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name
              ),
              matched.manualProductText?.trim(),
            ]
              .filter(Boolean)
              .join(', ')
          : '';
        return { ...row, productSummary };
      });
      setConfirmBulkPlaceOpen(false);
      triggerHaptic('success');
      setBulkResults({ message: res.message, details: enrichedDetails });
      setSelectedIds([]);
      setBulkMode(false);
    } catch (err: any) {
      showToast(err?.message || 'Bulk order placement failed', 'error');
    } finally {
      setPlacingBulk(false);
    }
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0 || orderTab !== 'pending') return;
    setConfirmBulkDeleteOpen(true);
  };

  const executeBulkDelete = async () => {
    if (selectedIds.length === 0 || orderTab !== 'pending') return;
    setDeletingBulk(true);
    try {
      const idSet = new Set(selectedIds);
      const targets = orders.filter(
        (o) =>
          idSet.has(o._id) &&
          o.status === 'pending' &&
          (isAdmin || Boolean(user?._id && o.createdBy === user._id))
      );
      let deletedCount = 0;
      for (const target of targets) {
        try {
          await deleteOrderLocal(target._id);
          deletedCount++;
        } catch {
          // continue deleting remaining selected orders
        }
      }
      setConfirmBulkDeleteOpen(false);
      setSelectedIds([]);
      setBulkMode(false);
      triggerHaptic('medium');
      showToast(`Deleted ${deletedCount} pending ${deletedCount === 1 ? 'order' : 'orders'}`, 'info');
    } catch (err: any) {
      showToast(err?.message || 'Bulk delete failed', 'error');
    } finally {
      setDeletingBulk(false);
    }
  };

  const handleBulkCopyInvoices = async () => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const invoices = filtered
      .filter((o) => idSet.has(o._id) && o.invoice)
      .map((o) => o.invoice);
    if (invoices.length === 0) return;
    await Clipboard.setStringAsync(invoices.join('\n')).catch(() => { });
    triggerHaptic('success');
    showToast(`Copied ${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'}`, 'success');
    setSelectedIds([]);
    setBulkMode(false);
  };

  const handleCopyAllSubmittedInvoices = async () => {
    const invoices = filtered.map((o) => o.invoice).filter(Boolean);
    if (invoices.length === 0) return;
    await Clipboard.setStringAsync(invoices.join('\n')).catch(() => { });
    triggerHaptic('success');
    showToast(`Copied all ${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'}`, 'success');
  };

  const handleCardPress = useCallback(
    (order: Order) => {
      if (bulkMode && canBulkSelectOrder(order)) {
        toggleSelect(order._id);
      } else {
        router.push(`/order/${order._id}`);
      }
    },
    [bulkMode, canBulkSelectOrder, toggleSelect]
  );

  const handleCardLongPress = useCallback(
    (order: Order) => {
      if (canBulkSelectOrder(order)) {
        triggerHaptic('medium');
        setBulkMode(true);
        toggleSelect(order._id);
      }
    },
    [canBulkSelectOrder, toggleSelect]
  );

  const sortLabel = sortMode === 'newest' ? 'Newest' : 'Highest COD';

  const renderHeader = () => (
    <View style={styles.listHeaderWrap}>
      {/* Interactive SteadFast Balance / Pending Summary Strip (matching 6.webp) */}
      {isAdmin ? (
        <View style={styles.balanceBanner}>
          <View style={styles.balanceLeft}>
            <View style={styles.walletCircle}>
              <MaterialIcons name="account-balance-wallet" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.balanceTitle}>Your SteadFast Balance</Text>
              <Text style={styles.balanceSub} numberOfLines={1}>
                {stats.pending} pending · {formatBDT(stats.pendingCod)} queued
              </Text>
            </View>
          </View>

          <SPressableScale onPress={handleTapBalance} accessibilityLabel="Check SteadFast balance">
            <View style={styles.balancePill}>
              <View style={styles.takaBadge}>
                {loadingBalance ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.takaSymbol}>৳</Text>
                )}
              </View>
              <Text style={[styles.balancePillText, SteadfastTheme.tabularNums]}>
                {balanceRevealed && steadfastBalance !== null
                  ? formatBDT(steadfastBalance).replace('৳', '')
                  : 'Tap for Balance'}
              </Text>
            </View>
          </SPressableScale>
        </View>
      ) : (
        <View style={styles.balanceBanner}>
          <View style={styles.balanceLeft}>
            <View style={styles.walletCircle}>
              <MaterialIcons name="local-shipping" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.balanceTitle}>Pending Orders</Text>
              <Text style={styles.balanceSub}>
                {stats.pending} pending · {formatBDT(stats.pendingCod)}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Quick Action 4-Tile Strip (matching 6.webp 4-card shortcuts) */}
      {!search ? (
        <View style={styles.quickGrid}>
          <SPressableScale
            style={styles.quickTileWrap}
            onPress={() => {
              triggerHaptic('light');
              router.push('/(tabs)/create');
            }}
          >
            <View style={styles.quickTile}>
              <View style={[styles.quickIconBox, { backgroundColor: '#E6F7F2' }]}>
                <MaterialIcons name="post-add" size={22} color="#00A87E" />
              </View>
              <Text style={styles.quickLabel} numberOfLines={1}>
                Add Order
              </Text>
            </View>
          </SPressableScale>

          <SPressableScale
            style={styles.quickTileWrap}
            onPress={() => {
              triggerHaptic('light');
              router.push('/(tabs)/courier');
            }}
          >
            <View style={styles.quickTile}>
              <View style={[styles.quickIconBox, { backgroundColor: '#FEF2F2' }]}>
                <MaterialIcons name="verified-user" size={21} color="#DC2626" />
              </View>
              <Text style={styles.quickLabel} numberOfLines={1}>
                Risk Check
              </Text>
            </View>
          </SPressableScale>

          {isAdmin ? (
            <SPressableScale
              style={styles.quickTileWrap}
              onPress={handleSyncAll}
              disabled={syncingAll}
            >
              <View style={styles.quickTile}>
                <View style={[styles.quickIconBox, { backgroundColor: '#EFF6FF' }]}>
                  {syncingAll ? (
                    <ActivityIndicator size="small" color="#2563EB" />
                  ) : (
                    <MaterialIcons name="sync" size={22} color="#2563EB" />
                  )}
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>
                  {syncingAll ? 'Syncing…' : 'Sync Live'}
                </Text>
              </View>
            </SPressableScale>
          ) : (
            <SPressableScale
              style={styles.quickTileWrap}
              onPress={() => {
                triggerHaptic('light');
                router.push('/(tabs)/products');
              }}
            >
              <View style={styles.quickTile}>
                <View style={[styles.quickIconBox, { backgroundColor: '#EFF6FF' }]}>
                  <MaterialIcons name="inventory-2" size={21} color="#2563EB" />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>
                  Products
                </Text>
              </View>
            </SPressableScale>
          )}

          {isAdmin ? (
            <SPressableScale
              style={styles.quickTileWrap}
              onPress={() => {
                triggerHaptic('light');
                if (bulkMode) {
                  setBulkMode(false);
                  setSelectedIds([]);
                } else {
                  setBulkMode(true);
                }
              }}
            >
              <View
                style={[
                  styles.quickTile,
                  bulkMode && {
                    borderColor: SteadfastTheme.primary,
                    backgroundColor: SteadfastTheme.primaryContainerSoft,
                  },
                ]}
              >
                <View style={[styles.quickIconBox, { backgroundColor: '#FFFBEB' }]}>
                  <MaterialIcons name="playlist-add-check" size={23} color="#D97706" />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>
                  {bulkMode ? 'Exit Bulk' : 'Bulk Send'}
                </Text>
              </View>
            </SPressableScale>
          ) : (
            <SPressableScale
              style={styles.quickTileWrap}
              onPress={() => {
                triggerHaptic('light');
                router.push('/(tabs)/settings');
              }}
            >
              <View style={styles.quickTile}>
                <View style={[styles.quickIconBox, { backgroundColor: '#FFFBEB' }]}>
                  <MaterialIcons name="tune" size={21} color="#D97706" />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>
                  Settings
                </Text>
              </View>
            </SPressableScale>
          )}
        </View>
      ) : null}

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={
            orderTab === 'submitted'
              ? 'Search invoice, name, phone or tracking…'
              : 'Search name, phone or address…'
          }
          placeholderTextColor={SteadfastTheme.muted}
          style={styles.searchInput}
          returnKeyType="search"
        />
        {search ? (
          <Pressable
            onPress={() => setSearch('')}
            style={styles.searchClearBtn}
            hitSlop={8}
          >
            <MaterialIcons name="close" size={18} color={SteadfastTheme.onSurfaceVariant} />
          </Pressable>
        ) : null}
        <View style={styles.searchAccentBtn}>
          <MaterialIcons name="search" size={19} color="#FFFFFF" />
        </View>
      </View>

      {/* Order Status Filter Pills (Left) + Select & Sort (Right) */}
      <View style={styles.filterToolbarRow}>
        <View style={styles.orderFilterRow}>
          <SFilterPill
            label="Pending"
            count={stats.pending}
            selected={orderTab === 'pending'}
            compact
            onPress={() => handleChangeTab('pending')}
          />
          <SFilterPill
            label="Submitted"
            count={stats.placed}
            selected={orderTab === 'submitted'}
            compact
            onPress={() => handleChangeTab('submitted')}
          />
        </View>

        <View style={styles.subControlActions}>
          {orderTab === 'submitted' && filtered.length > 0 && !bulkMode ? (
            <Pressable
              onPress={handleCopyAllSubmittedInvoices}
              style={({ pressed }) => [styles.sortPill, pressed && { opacity: 0.7 }]}
              hitSlop={6}
            >
              <MaterialIcons name="content-copy" size={14} color={SteadfastTheme.primaryDark} />
              <Text style={styles.sortPillText}>Copy All</Text>
            </Pressable>
          ) : null}
          {selectableVisibleIds.length > 0 ? (
            <Pressable
              onPress={() => {
                triggerHaptic('selection');
                if (bulkMode) {
                  setBulkMode(false);
                  setSelectedIds([]);
                } else {
                  setBulkMode(true);
                }
              }}
              style={({ pressed }) => [
                styles.sortPill,
                bulkMode && {
                  backgroundColor: SteadfastTheme.primaryContainer,
                  borderColor: SteadfastTheme.primary,
                },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={6}
            >
              <MaterialIcons
                name={bulkMode ? 'close' : 'checklist'}
                size={15}
                color={SteadfastTheme.primaryDark}
              />
              <Text style={styles.sortPillText}>{bulkMode ? 'Done' : 'Select'}</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={cycleSort}
            style={({ pressed }) => [styles.sortPill, pressed && { opacity: 0.7 }]}
            hitSlop={6}
          >
            <MaterialIcons name="swap-vert" size={16} color={SteadfastTheme.primaryDark} />
            <Text style={styles.sortPillText}>{sortLabel}</Text>
          </Pressable>
        </View>
      </View>

      {/* Bulk Selection Control Strip */}
      {bulkMode ? (
        <Animated.View
          entering={BULK_BAR_ENTER}
          style={styles.bulkBar}
        >
          <Pressable onPress={selectAllVisible} style={styles.selectAllBtn}>
            <MaterialIcons
              name={
                selectedIds.length === selectableVisibleIds.length &&
                  selectableVisibleIds.length > 0
                  ? 'check-box'
                  : 'check-box-outline-blank'
              }
              size={20}
              color={SteadfastTheme.primary}
            />
            <View>
              <Text style={styles.selectAllText}>
                Select all ({selectableVisibleIds.length})
              </Text>
              {selectedIds.length > 0 ? (
                <Text style={[styles.selectAllSub, SteadfastTheme.tabularNums]}>
                  {orderTab === 'submitted'
                    ? `${selectedIds.length} selected`
                    : `COD: ${formatBDT(selectedTotalCod)}`}
                </Text>
              ) : null}
            </View>
          </Pressable>

          {orderTab === 'submitted' ? (
            <SButton
              label={`Copy Invoices (${selectedIds.length})`}
              icon="content-copy"
              compact
              disabled={selectedIds.length === 0}
              onPress={handleBulkCopyInvoices}
            />
          ) : (
            <View style={styles.bulkActionsRow}>
              <SButton
                label={`Delete (${selectedIds.length})`}
                icon="delete-outline"
                variant="dangerSoft"
                compact
                loading={deletingBulk}
                disabled={selectedIds.length === 0}
                onPress={handleBulkDelete}
              />
              {isAdmin ? (
                <SButton
                  label={`Send (${selectedIds.length})`}
                  icon="local-shipping"
                  compact
                  loading={placingBulk}
                  disabled={selectedIds.length === 0}
                  onPress={handleBulkPlace}
                />
              ) : null}
            </View>
          )}
        </Animated.View>
      ) : null}

      {ordersError ? (
        <SInlineError message={ordersError} onRetry={refreshOrders} />
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      {/* Signature SteadFast Emerald Header (matching 6.webp) */}
      <View style={[styles.emeraldHeader, { paddingTop: Math.max(insets.top, 10) + 6 }]}>
        <SteadfastLogoMark size={38} inverted />

        <Pressable
          onPress={() => router.push('/(tabs)/settings')}
          style={styles.businessPill}
        >
          <MaterialIcons name="storefront" size={17} color={SteadfastTheme.primaryDark} />
          <View style={{ flex: 1 }}>
            <View style={styles.businessTopLine}>
              <Text style={styles.businessMicro}>ORDERFLOW</Text>
              <View style={[styles.roleBadge, isTestMode && { backgroundColor: SteadfastTheme.purple }]}>
                <Text style={styles.roleBadgeText}>
                  {isTestMode ? '★ TEST' : isAdmin ? '★ ADMIN' : 'STAFF'}
                </Text>
              </View>
            </View>
            <Text style={styles.businessName} numberOfLines={1}>
              {user?.name || 'Workspace'}
            </Text>
          </View>
          <MaterialIcons name="keyboard-arrow-down" size={18} color={SteadfastTheme.muted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="SteadFast Courier Hub"
          onPress={() => {
            triggerHaptic('light');
            router.push('/(tabs)/courier');
          }}
          style={({ pressed }) => [
            styles.headerIconBtn,
            pressed && { backgroundColor: 'rgba(255,255,255,0.26)' },
          ]}
          hitSlop={6}
        >
          <MaterialIcons name="local-shipping" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Curved Off-White Content Sheet overlapping Emerald Header */}
      <View style={styles.curvedSheet}>
        {!hasLoadedOrders && loadingOrders ? (
          <ScrollView
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {renderHeader()}
            <SSkeletonGroup>
              <OrderCardSkeleton />
              <OrderCardSkeleton />
              <OrderCardSkeleton />
              <OrderCardSkeleton />
            </SSkeletonGroup>
          </ScrollView>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            ListHeaderComponent={renderHeader()}
            renderItem={({ item }) => (
              <OrderCard
                item={item}
                currentUserId={user?._id}
                isAdmin={isAdmin}
                isTestMode={isTestMode}
                defaultWeight={settings.defaultOrderWeight ?? 0.5}
                nowTick={nowTick}
                bulkMode={bulkMode}
                canBulkSelect={canBulkSelectOrder(item)}
                isSelected={selectedIds.includes(item._id)}
                busyOrderId={busyOrderId}
                onPress={handleCardPress}
                onLongPress={handleCardLongPress}
                onCall={handleCall}
                onCopy={handleCopy}
                onQuickPlace={handleQuickPlace}
                onQuickDelete={handleQuickDelete}
                onQuickSync={handleQuickSync}
              />
            )}
            removeClippedSubviews
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={7}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={loadingOrders}
                onRefresh={refreshOrders}
                tintColor={SteadfastTheme.primary}
                colors={[SteadfastTheme.primary]}
              />
            }
            ListEmptyComponent={
              <SEmptyState
                icon={search ? 'search-off' : 'inbox'}
                title={
                  search
                    ? 'No matching orders'
                    : orderTab === 'submitted'
                      ? 'No submitted orders'
                      : 'No pending orders'
                }
                subtitle={
                  search
                    ? 'Try a different phone number, invoice or customer name.'
                    : orderTab === 'submitted'
                      ? 'Orders sent to SteadFast will appear here. You can copy invoices in bulk.'
                      : 'Tap the + button below to add orders, or check Submitted for sent parcels.'
                }
                action={
                  search ? (
                    <SButton
                      label="Clear Search"
                      variant="mint"
                      compact
                      onPress={() => setSearch('')}
                    />
                  ) : (
                    <SButton
                      label="Add Order"
                      icon="add"
                      onPress={() => router.push('/(tabs)/create')}
                    />
                  )
                }
              />
            }
          />
        )}
      </View>

      {/* Bulk Results Sheet */}
      <SModalSheet
        visible={Boolean(bulkResults)}
        title="SteadFast Bulk Result"
        subtitle={bulkResults?.message}
        onClose={() => setBulkResults(null)}
      >
        <View style={{ gap: 8 }}>
          {bulkResults?.details.map((row, idx) => {
            const cidText = row.consignment_id ? String(row.consignment_id) : '';
            const prodText = row.productSummary?.trim() || '';
            const copyLine =
              cidText && prodText
                ? `${cidText} - ${prodText}`
                : cidText || prodText;

            return (
              <View key={`${row.invoice}-${idx}`} style={styles.resultRow}>
                <MaterialIcons
                  name={row.status === 'success' ? 'check-circle' : 'error-outline'}
                  size={20}
                  color={
                    row.status === 'success'
                      ? SteadfastTheme.success
                      : SteadfastTheme.error
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultInvoice} selectable>{row.invoice}</Text>
                  <Text style={styles.resultSub} selectable>
                    {row.status === 'success'
                      ? `CN#${row.consignment_id} · ${row.tracking_code || ''}`
                      : row.error || 'Failed'}
                  </Text>
                  {copyLine ? (
                    <Pressable
                      onPress={() => handleCopy(copyLine, 'Consignment & product')}
                      style={({ pressed }) => [
                        styles.resultCopyBox,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text style={styles.resultCopyText} selectable>
                        {copyLine}
                      </Text>
                      <MaterialIcons
                        name="content-copy"
                        size={14}
                        color={SteadfastTheme.primaryDark}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
        {bulkResults?.details.some((d) => d.consignment_id || d.productSummary) ? (
          <SButton
            label="Copy All (Consignment ID & Products)"
            icon="content-copy"
            variant="mint"
            compact
            onPress={() => {
              const lines = (bulkResults?.details || [])
                .map((d) => {
                  const cidText = d.consignment_id ? String(d.consignment_id) : '';
                  const prodText = d.productSummary?.trim() || '';
                  return cidText && prodText
                    ? `${cidText} - ${prodText}`
                    : cidText || prodText;
                })
                .filter(Boolean)
                .join('\n');
              if (lines) void handleCopy(lines, 'Consignment IDs & products');
            }}
            style={{ marginTop: 14 }}
          />
        ) : null}
        <SButton
          label="Done"
          onPress={() => setBulkResults(null)}
          style={{ marginTop: 10 }}
        />
      </SModalSheet>

      <SConfirmModal
        visible={Boolean(confirmQuickPlaceOrder)}
        title="Send to SteadFast"
        message={
          confirmQuickPlaceOrder
            ? `Place ${confirmQuickPlaceOrder.recipient_name} (${formatBDT(confirmQuickPlaceOrder.cod_amount)}) on SteadFast Courier? Once submitted, it cannot be deleted.`
            : ''
        }
        confirmLabel="Send Now"
        loading={Boolean(confirmQuickPlaceOrder && busyOrderId === confirmQuickPlaceOrder._id)}
        onConfirm={executeQuickPlace}
        onCancel={() => setConfirmQuickPlaceOrder(null)}
      />

      <SConfirmModal
        visible={Boolean(confirmQuickDeleteOrder)}
        title="Delete Pending Order"
        message={
          confirmQuickDeleteOrder
            ? `Delete pending order for ${confirmQuickDeleteOrder.recipient_name}? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        loading={Boolean(confirmQuickDeleteOrder && busyOrderId === confirmQuickDeleteOrder._id)}
        onConfirm={executeQuickDelete}
        onCancel={() => setConfirmQuickDeleteOrder(null)}
      />

      <SConfirmModal
        visible={confirmBulkPlaceOpen}
        title="Send to SteadFast"
        message={`Send ${selectedIds.length} selected order(s) totaling ${formatBDT(selectedTotalCod)} to SteadFast? Submitted orders cannot be deleted.`}
        confirmLabel="Send Orders"
        loading={placingBulk}
        onConfirm={executeBulkPlace}
        onCancel={() => setConfirmBulkPlaceOpen(false)}
      />

      <SConfirmModal
        visible={confirmBulkDeleteOpen}
        title="Bulk Delete Pending Orders"
        message={`Delete ${selectedIds.length} selected pending ${selectedIds.length === 1 ? 'order' : 'orders'}? This cannot be undone.`}
        confirmLabel="Delete All"
        destructive
        loading={deletingBulk}
        onConfirm={executeBulkDelete}
        onCancel={() => setConfirmBulkDeleteOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SteadfastTheme.primary,
  },
  emeraldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SteadfastTheme.space.lg,
    paddingBottom: 16,
    backgroundColor: SteadfastTheme.primary,
  },
  businessPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: SteadfastTheme.surface,
    borderRadius: 13,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    paddingVertical: 6,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  businessTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  businessMicro: {
    fontSize: 9.5,
    fontWeight: '700',
    color: SteadfastTheme.muted,
    letterSpacing: 0.4,
  },
  roleBadge: {
    backgroundColor: SteadfastTheme.primary,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  roleBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  businessName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    marginTop: 1,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  curvedSheet: {
    flex: 1,
    backgroundColor: SteadfastTheme.canvas,
    borderTopLeftRadius: SteadfastTheme.radius.xl,
    borderTopRightRadius: SteadfastTheme.radius.xl,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  listHeaderWrap: {
    paddingTop: SteadfastTheme.space.lg,
    paddingBottom: 6,
  },
  balanceBanner: {
    marginHorizontal: SteadfastTheme.space.lg,
    backgroundColor: SteadfastTheme.primaryBanner,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
    boxShadow: SteadfastTheme.shadows.card,
  },
  balanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  walletCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  balanceSub: {
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.82)',
    marginTop: 1,
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 11,
    borderRadius: SteadfastTheme.radius.pill,
  },
  takaBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  takaSymbol: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  balancePillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },

  // 4-Tile Quick Actions
  quickGrid: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: SteadfastTheme.space.lg,
    marginBottom: 12,
  },
  quickTileWrap: {
    flex: 1,
  },
  quickTile: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 6,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  quickIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },

  // Search Bar
  searchBar: {
    marginHorizontal: SteadfastTheme.space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    paddingLeft: 14,
    paddingRight: 5,
    height: 46,
    gap: 6,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: SteadfastTheme.onSurface,
  },
  searchClearBtn: {
    padding: 4,
  },
  searchAccentBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Filter Row & Sub-bar
  filterRow: {
    paddingHorizontal: SteadfastTheme.space.lg,
    gap: 8,
    paddingBottom: 10,
  },
  subControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SteadfastTheme.space.lg + 2,
    paddingBottom: 6,
  },
  resultCountText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: SteadfastTheme.radius.pill,
  },
  sortPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },

  // Bulk Bar
  bulkBar: {
    marginHorizontal: SteadfastTheme.space.lg,
    marginTop: 4,
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: SteadfastTheme.primaryContainerSoft,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  selectAllText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  selectAllSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: SteadfastTheme.primaryDark,
  },

  // List & Cards
  listContent: {
    paddingBottom: 36,
  },
  initialLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13.5,
    color: SteadfastTheme.muted,
    fontWeight: '500',
  },
  orderCard: {
    marginHorizontal: SteadfastTheme.space.lg,
    marginBottom: 12,
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 14,
    boxShadow: SteadfastTheme.shadows.card,
  },
  orderCardSelected: {
    borderColor: SteadfastTheme.primary,
    backgroundColor: SteadfastTheme.primaryContainerSoft,
  },
  orderCardPressed: {
    backgroundColor: SteadfastTheme.surfaceSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bulkCheckWrap: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusIconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerName: {
    fontSize: 15.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  codeText: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  dotSep: {
    color: SteadfastTheme.muted,
  },
  trackingMini: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
    flexShrink: 1,
  },
  codBlock: {
    alignItems: 'flex-end',
    gap: 4,
  },
  codVal: {
    fontSize: 16.5,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
    letterSpacing: -0.3,
  },
  detailsSurface: {
    marginTop: 11,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.divider,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  miniIconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mintCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  neutralCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
    lineHeight: 18,
  },
  itemSummaryText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 11,
  },
  footerMintBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  footerMintText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onPrimaryContainer,
  },
  footerPrimaryBtn: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.primary,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  footerPrimaryText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footerOutlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  footerOutlineText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  footerDangerBtn: {
    width: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SteadfastTheme.errorContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 8,
  },
  footerDangerIconBtn: {
    width: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SteadfastTheme.errorContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 8,
  },
  filterToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 8,
    columnGap: 6,
    paddingHorizontal: SteadfastTheme.space.lg,
    paddingBottom: 8,
  },
  subControlActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginLeft: 'auto',
  },
  orderFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bulkActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerNeutralBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.surfaceVariant,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  footerNeutralText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  attributionText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  readOnlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: SteadfastTheme.surfaceVariant,
  },
  readOnlyText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  draftsNoticeStrip: {
    marginHorizontal: SteadfastTheme.space.lg,
    marginTop: 4,
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SteadfastTheme.warningContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.warningBorder,
    borderRadius: SteadfastTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  draftsNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onWarningContainer,
  },
  draftsVerifyBar: {
    marginHorizontal: SteadfastTheme.space.lg,
    marginTop: 4,
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: SteadfastTheme.warningContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.warningBorder,
    borderRadius: SteadfastTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  draftsVerifyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: SteadfastTheme.onWarningContainer,
  },
  draftsVerifySub: {
    fontSize: 11.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 1,
  },

  // Bulk Result Modal
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    borderRadius: 12,
  },
  resultInvoice: {
    fontSize: 14,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  resultSub: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  resultCopyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 7,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  resultCopyText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: SteadfastTheme.primaryDeep,
  },
});
