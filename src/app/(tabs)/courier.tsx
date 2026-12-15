import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  FraudBadgeCard,
  SButton,
  SCard,
  SEmptyState,
  SFilterPill,
  SHeader,
  SSegmentedControl,
  SStatusBadge,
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
import {
  FraudCheckResult,
  Order,
  SteadFastDeliveryStatus,
  SteadFastParcelStates,
  SteadFastPayment,
  SteadFastStats,
  SteadFastTrackingEvent,
} from '@/types/models';
import { toEnglishDigits } from '@/utils/order-parser';

type HubTab = 'parcels' | 'tools' | 'overview' | 'payouts';
type ParcelFilter = 'in_transit' | 'delivered' | 'cancelled' | 'all';

const CANCELLED_STATUSES = new Set([
  'cancelled',
  'cancelled_approval_pending',
  'cancelled_return_proccessing',
  'cancelled_return_rider_assigned',
  'cancelled_return_received',
]);

const DELIVERED_STATUSES = new Set([
  'delivered',
  'delivered_approval_pending',
  'partial_delivered',
  'partial_delivered_approval_pending',
]);

export default function SteadFastScreen() {
  const {
    user,
    isAdmin,
    isTestMode,
    orders,
    loadingOrders,
    settings,
    steadfastBalance,
    loadingBalance,
    refreshBalance,
    refreshOrders,
    upsertOrdersCache,
    syncNow,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<HubTab>('parcels');
  const [parcelFilter, setParcelFilter] = useState<ParcelFilter>('in_transit');
  const [parcelSearch, setParcelSearch] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const parcelCounts = useMemo(() => {
    let inTransit = 0;
    let delivered = 0;
    let cancelled = 0;
    let total = 0;

    for (const o of orders) {
      if (o.status !== 'placed') continue;
      total++;
      const ds = o.delivery_status || 'in_review';
      if (DELIVERED_STATUSES.has(ds)) delivered++;
      else if (CANCELLED_STATUSES.has(ds)) cancelled++;
      else inTransit++;
    }
    return { all: total, inTransit, delivered, cancelled };
  }, [orders]);

  const filteredParcels = useMemo(() => {
    const q = parcelSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.status !== 'placed') return false;
      const ds = o.delivery_status || 'in_review';
      if (parcelFilter === 'in_transit') {
        if (DELIVERED_STATUSES.has(ds) || CANCELLED_STATUSES.has(ds)) return false;
      } else if (parcelFilter === 'delivered') {
        if (!DELIVERED_STATUSES.has(ds)) return false;
      } else if (parcelFilter === 'cancelled') {
        if (!CANCELLED_STATUSES.has(ds)) return false;
      }
      if (!q) return true;
      const prodNames = o.products.map((p) => p.name.toLowerCase()).join(' ');
      return (
        o.recipient_name.toLowerCase().includes(q) ||
        o.recipient_phone.includes(q) ||
        o.recipient_address.toLowerCase().includes(q) ||
        (o.tracking_code || '').toLowerCase().includes(q) ||
        String(o.consignment_id || '').includes(q) ||
        (o.manualProductText || '').toLowerCase().includes(q) ||
        prodNames.includes(q) ||
        (o.createdByName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, parcelFilter, parcelSearch]);

  const handleCopy = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value).catch(() => {});
    triggerHaptic('light');
    showToast(`${label} copied`, 'info');
  };

  const handleRefreshParcelStatus = async (order: Order) => {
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
  };

  const [pinging, setPinging] = useState(false);
  const [pingInfo, setPingInfo] = useState<string | null>(null);

  const [fraudPhone, setFraudPhone] = useState('');
  const [fraudLoading, setFraudLoading] = useState(false);
  const [fraudResult, setFraudResult] = useState<{
    phone: string;
    data: FraudCheckResult;
  } | null>(null);

  const [lookupType, setLookupType] = useState<'cid_with_return' | 'invoice' | 'trackingCode'>(
    'cid_with_return'
  );
  const [lookupValue, setLookupValue] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<SteadFastDeliveryStatus | null>(null);
  const [lookupTimeline, setLookupTimeline] = useState<SteadFastTrackingEvent[] | null>(null);

  const [loadingOverview, setLoadingOverview] = useState(false);
  const [parcelStates, setParcelStates] = useState<SteadFastParcelStates | null>(null);
  const [stats, setStats] = useState<SteadFastStats | null>(null);

  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [payments, setPayments] = useState<SteadFastPayment[]>([]);

  const [syncingAll, setSyncingAll] = useState(false);

  const handlePing = async () => {
    setPinging(true);
    try {
      const res = await api.steadfastPing();
      setPingInfo(`Reachable (${res.version}) · ${new Date(res.time).toLocaleTimeString()}`);
      triggerHaptic('success');
      showToast(`SteadFast API ${res.message}!`, 'success');
    } catch (err: any) {
      setPingInfo(null);
      showToast(err?.message || 'Cannot reach SteadFast API', 'error');
    } finally {
      setPinging(false);
    }
  };

  const handleFraudCheck = async () => {
    const cleaned = toEnglishDigits(fraudPhone).replace(/\D/g, '');
    const normalized =
      cleaned.startsWith('880') && cleaned.length === 13 ? cleaned.slice(2) : cleaned;
    if (!isTestMode && !/^01\d{9}$/.test(normalized)) {
      showToast('Enter an 11-digit phone starting with 01', 'error');
      return;
    }
    if (!normalized) {
      showToast('Enter a phone number', 'error');
      return;
    }
    setFraudLoading(true);
    try {
      const data = await api.steadfastFraudCheck(normalized);
      setFraudResult({ phone: normalized, data });
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Fraud check failed', 'error');
    } finally {
      setFraudLoading(false);
    }
  };

  const handleStatusLookup = async () => {
    if (!lookupValue.trim()) {
      showToast('Enter an ID or tracking code', 'error');
      return;
    }
    setLookupLoading(true);
    setLookupStatus(null);
    setLookupTimeline(null);
    try {
      const res = await api.steadfastCheckStatus({
        type: lookupType,
        value: lookupValue.trim(),
      });
      setLookupStatus(res.delivery_status);
      if (lookupType === 'invoice') {
        const events = await api.steadfastGetTrackings(lookupValue.trim()).catch(() => []);
        setLookupTimeline(events);
      }
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Status lookup failed', 'error');
    } finally {
      setLookupLoading(false);
    }
  };

  const loadOverview = async () => {
    setLoadingOverview(true);
    try {
      const [statesData, statsData] = await Promise.all([
        api.steadfastGetParcelStates(),
        api.steadfastGetStats(),
      ]);
      setParcelStates(statesData);
      setStats(statsData);
      triggerHaptic('light');
    } catch (err: any) {
      showToast(err?.message || 'Could not load SteadFast overview', 'error');
    } finally {
      setLoadingOverview(false);
    }
  };

  const loadPayouts = async () => {
    setLoadingPayouts(true);
    try {
      const list = await api.steadfastGetPayments(1, 'desc');
      setPayments(list);
      triggerHaptic('light');
    } catch (err: any) {
      showToast(err?.message || 'Could not load payouts', 'error');
    } finally {
      setLoadingPayouts(false);
    }
  };

  const handleSyncAll = async () => {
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

  const handleSwitchTab = (next: HubTab) => {
    setTab(next);
    if (next === 'overview' && !parcelStates && (isTestMode || settings.hasSteadfastCredentials)) {
      loadOverview();
    }
    if (next === 'payouts' && payments.length === 0 && (isTestMode || settings.hasSteadfastCredentials)) {
      loadPayouts();
    }
  };

  const lookupMeta = lookupStatus ? getDeliveryStatusMeta(lookupStatus) : null;

  return (
    <View style={styles.root}>
      <SHeader
        title="Courier"
        subtitle={
          isTestMode
            ? 'Test Mode · Simulated SteadFast (Local SQLite)'
            : !isAdmin
            ? 'Delivery risk check & parcel tracking'
            : settings.hasSteadfastCredentials
            ? 'SteadFast API v1 connected'
            : 'Configure SteadFast API keys in Profile'
        }
      />

      <View style={styles.curvedSheet}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={loadingOrders}
              onRefresh={refreshOrders}
              tintColor={SteadfastTheme.primary}
              colors={[SteadfastTheme.primary]}
            />
          }
        >
          <SSegmentedControl<HubTab>
            value={tab}
            onChange={handleSwitchTab}
            options={
              isAdmin
                ? [
                    { key: 'parcels', label: 'Orders' },
                    { key: 'tools', label: 'Tools' },
                    { key: 'overview', label: 'Stats' },
                    { key: 'payouts', label: 'Payouts' },
                  ]
                : [
                    { key: 'parcels', label: 'Courier Orders' },
                    { key: 'tools', label: 'Risk & Track' },
                  ]
            }
            style={{ marginBottom: 14 }}
          />

          {tab === 'parcels' ? (
            <View style={{ gap: 12 }}>
              {/* Search + Sync Strip */}
              <View style={styles.parcelSearchRow}>
                <View style={styles.parcelSearchBox}>
                  <MaterialIcons name="search" size={18} color={SteadfastTheme.muted} />
                  <TextInput
                    value={parcelSearch}
                    onChangeText={setParcelSearch}
                    placeholder="Search name, phone or tracking…"
                    placeholderTextColor={SteadfastTheme.muted}
                    style={styles.parcelSearchInput}
                  />
                  {parcelSearch ? (
                    <Pressable onPress={() => setParcelSearch('')} hitSlop={8}>
                      <MaterialIcons name="close" size={16} color={SteadfastTheme.muted} />
                    </Pressable>
                  ) : null}
                </View>
                {isAdmin ? (
                  <Pressable
                    onPress={handleSyncAll}
                    disabled={syncingAll}
                    style={({ pressed }) => [
                      styles.syncSquareBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityLabel="Sync courier statuses"
                  >
                    {syncingAll ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <MaterialIcons name="sync" size={20} color="#FFFFFF" />
                    )}
                  </Pressable>
                ) : null}
              </View>

              {/* Courier Order Status Filter Pills: In Transit, Delivered, Cancelled, All */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.parcelFilterRow}
              >
                <SFilterPill
                  label="In Transit"
                  count={parcelCounts.inTransit}
                  selected={parcelFilter === 'in_transit'}
                  onPress={() => setParcelFilter('in_transit')}
                />
                <SFilterPill
                  label="Delivered"
                  count={parcelCounts.delivered}
                  selected={parcelFilter === 'delivered'}
                  onPress={() => setParcelFilter('delivered')}
                />
                <SFilterPill
                  label="Cancelled"
                  count={parcelCounts.cancelled}
                  selected={parcelFilter === 'cancelled'}
                  onPress={() => setParcelFilter('cancelled')}
                />
                <SFilterPill
                  label="All"
                  count={parcelCounts.all}
                  selected={parcelFilter === 'all'}
                  onPress={() => setParcelFilter('all')}
                />
              </ScrollView>

              {filteredParcels.length === 0 ? (
                <SEmptyState
                  icon={parcelSearch ? 'search-off' : 'local-shipping'}
                  title={
                    parcelSearch
                      ? 'No matching parcels'
                      : parcelFilter === 'in_transit'
                      ? 'No parcels in transit'
                      : parcelFilter === 'delivered'
                      ? 'No delivered parcels yet'
                      : parcelFilter === 'cancelled'
                      ? 'No cancelled parcels'
                      : 'No courier orders yet'
                  }
                  subtitle={
                    parcelSearch
                      ? 'Try a different phone, name, or tracking code.'
                      : 'Orders sent to SteadFast will appear here.'
                  }
                  action={
                    parcelSearch ? (
                      <SButton
                        label="Clear Search"
                        variant="mint"
                        compact
                        onPress={() => setParcelSearch('')}
                      />
                    ) : undefined
                  }
                />
              ) : (
                <View style={{ gap: 10 }}>
                  {filteredParcels.map((item) => {
                    const meta = getDeliveryStatusMeta(item.delivery_status || 'in_review');
                    const isOwner = Boolean(user?._id && item.createdBy === user._id);
                    const addedByLabel = isOwner ? 'You' : item.createdByName || 'Staff';
                    const addedAgo = formatRelativeTime(item.createdAt, nowTick);
                    const isBusy = busyOrderId === item._id;
                    const itemSummary = [
                      ...item.products.map((p) =>
                        p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name
                      ),
                      item.manualProductText?.trim(),
                    ]
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <Pressable
                        key={item._id}
                        onPress={() => router.push(`/order/${item._id}`)}
                        style={({ pressed }) => [
                          styles.parcelCard,
                          pressed && { backgroundColor: SteadfastTheme.surfaceSubtle },
                        ]}
                      >
                        <View style={styles.parcelTop}>
                          <View
                            style={[
                              styles.parcelIconTile,
                              { backgroundColor: meta.bg, borderColor: meta.border },
                            ]}
                          >
                            <MaterialIcons
                              name={meta.icon as keyof typeof MaterialIcons.glyphMap}
                              size={18}
                              color={meta.color}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.parcelName} numberOfLines={1}>
                              {item.recipient_name}
                            </Text>
                            <Text style={styles.parcelMeta} numberOfLines={1}>
                              {addedByLabel}
                              {addedAgo ? ` · ${addedAgo}` : ''}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 4 }}>
                            <Text style={[styles.parcelCod, SteadfastTheme.tabularNums]}>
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

                        <View style={styles.parcelDetails}>
                          <View style={styles.parcelDetailRow}>
                            <MaterialIcons name="call" size={14} color={SteadfastTheme.primaryDark} />
                            <Text style={[styles.parcelPhone, SteadfastTheme.tabularNums]}>
                              {item.recipient_phone}
                            </Text>
                            <View style={{ flex: 1 }} />
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                Linking.openURL(`tel:${item.recipient_phone}`).catch(() => {});
                              }}
                              style={styles.parcelMiniBtn}
                              hitSlop={6}
                            >
                              <MaterialIcons name="call" size={14} color={SteadfastTheme.primaryDark} />
                            </Pressable>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                handleCopy(item.recipient_phone, 'Phone');
                              }}
                              style={styles.parcelMiniNeutralBtn}
                              hitSlop={6}
                            >
                              <MaterialIcons
                                name="content-copy"
                                size={13}
                                color={SteadfastTheme.onSurfaceVariant}
                              />
                            </Pressable>
                          </View>
                          <Text style={styles.parcelAddr} numberOfLines={2}>
                            {item.recipient_address}
                          </Text>
                          {itemSummary ? (
                            <Text style={styles.parcelItems} numberOfLines={1}>
                              {itemSummary}
                            </Text>
                          ) : null}
                        </View>

                        <View style={styles.parcelFooter}>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              handleCopy(
                                item.tracking_code || String(item.consignment_id || ''),
                                'Tracking'
                              );
                            }}
                            style={({ pressed }) => [
                              styles.parcelFooterMint,
                              pressed && { opacity: 0.78 },
                            ]}
                          >
                            <MaterialIcons
                              name="content-copy"
                              size={14}
                              color={SteadfastTheme.onPrimaryContainer}
                            />
                            <Text style={styles.parcelFooterMintText}>
                              {item.tracking_code || (item.consignment_id ? `CN#${item.consignment_id}` : 'Copy Track')}
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isBusy}
                            onPress={(e) => {
                              e.stopPropagation();
                              handleRefreshParcelStatus(item);
                            }}
                            style={({ pressed }) => [
                              styles.parcelFooterOutline,
                              pressed && { opacity: 0.78 },
                            ]}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color={SteadfastTheme.primaryDark} />
                            ) : (
                              <MaterialIcons name="sync" size={14} color={SteadfastTheme.primaryDark} />
                            )}
                            <Text style={styles.parcelFooterOutlineText}>
                              {isBusy ? 'Syncing…' : 'Refresh'}
                            </Text>
                          </Pressable>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : tab === 'tools' ? (
            <View style={{ gap: 14 }}>
              {/* Deep Forest Emerald Wallet Card (matching 9.webp!) */}
              {isAdmin ? (
                <View style={styles.walletCard}>
                  <Text style={styles.walletLabel}>My SteadFast Wallet</Text>
                  <Text style={[styles.walletBalance, SteadfastTheme.tabularNums]} selectable>
                    {steadfastBalance !== null ? formatBDT(steadfastBalance) : '৳ —'}
                  </Text>
                  <Text style={styles.walletSub}>
                    Live withdrawable balance from SteadFast Courier
                  </Text>

                  <View style={styles.walletActions}>
                    <Pressable
                      onPress={() => {
                        triggerHaptic('light');
                        refreshBalance();
                      }}
                      disabled={loadingBalance}
                      style={({ pressed }) => [
                        styles.walletWhiteBtn,
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      {loadingBalance ? (
                        <ActivityIndicator size="small" color={SteadfastTheme.primaryDark} />
                      ) : (
                        <MaterialIcons name="refresh" size={16} color={SteadfastTheme.primaryDark} />
                      )}
                      <Text style={styles.walletWhiteBtnText}>
                        {loadingBalance ? 'Loading…' : 'Check Balance'}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={handleSyncAll}
                      disabled={syncingAll}
                      style={({ pressed }) => [
                        styles.walletGhostBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      {syncingAll ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="sync" size={16} color="#FFFFFF" />
                      )}
                      <Text style={styles.walletGhostBtnText}>Sync Orders</Text>
                    </Pressable>

                    <Pressable
                      onPress={handlePing}
                      disabled={pinging}
                      style={({ pressed }) => [
                        styles.walletGhostIconBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                      accessibilityLabel="Ping SteadFast API"
                    >
                      {pinging ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="wifi-tethering" size={18} color="#FFFFFF" />
                      )}
                    </Pressable>
                  </View>

                  {pingInfo ? (
                    <View style={styles.pingPill}>
                      <View style={styles.pingDot} />
                      <Text style={styles.pingText}>{pingInfo}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Delivery Risk Check Card (matching 8.webp!) */}
              <SCard>
                <View style={styles.cardHeaderRow}>
                  <View style={[styles.cardIconBox, { backgroundColor: SteadfastTheme.errorContainer }]}>
                    <MaterialIcons name="verified-user" size={18} color={SteadfastTheme.error} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Delivery Risk Check</Text>
                    <Text style={styles.cardSub}>
                      Check delivery vs cancel ratio by phone before shipping
                    </Text>
                  </View>
                </View>

                <View style={styles.searchInputRow}>
                  <TextInput
                    placeholder="Enter 11-digit number (017…)"
                    placeholderTextColor={SteadfastTheme.muted}
                    value={fraudPhone}
                    onChangeText={setFraudPhone}
                    keyboardType="phone-pad"
                    onSubmitEditing={handleFraudCheck}
                    style={styles.inlineInput}
                  />
                  <Pressable
                    onPress={handleFraudCheck}
                    disabled={fraudLoading}
                    style={({ pressed }) => [
                      styles.emeraldSquareBtn,
                      pressed && { opacity: 0.82 },
                    ]}
                    accessibilityLabel="Check fraud score"
                  >
                    {fraudLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <MaterialIcons name="search" size={21} color="#FFFFFF" />
                    )}
                  </Pressable>
                </View>

                {fraudResult ? (
                  <FraudBadgeCard
                    phone={fraudResult.phone}
                    result={fraudResult.data}
                    onDismiss={() => setFraudResult(null)}
                  />
                ) : null}
              </SCard>

              {/* Track Delivery Status Card */}
              <SCard>
                <View style={styles.cardHeaderRow}>
                  <View style={[styles.cardIconBox, { backgroundColor: SteadfastTheme.primaryContainer }]}>
                    <MaterialIcons name="local-shipping" size={18} color={SteadfastTheme.primaryDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Track Delivery Status</Text>
                    <Text style={styles.cardSub}>
                      Live status & return tracking by CID, Invoice, or Code
                    </Text>
                  </View>
                </View>

                <View style={styles.chipRow}>
                  <SFilterPill
                    label="Consignment ID"
                    selected={lookupType === 'cid_with_return'}
                    onPress={() => setLookupType('cid_with_return')}
                  />
                  <SFilterPill
                    label="Invoice"
                    selected={lookupType === 'invoice'}
                    onPress={() => setLookupType('invoice')}
                  />
                  <SFilterPill
                    label="Tracking Code"
                    selected={lookupType === 'trackingCode'}
                    onPress={() => setLookupType('trackingCode')}
                  />
                </View>

                <View style={styles.searchInputRow}>
                  <TextInput
                    placeholder={
                      lookupType === 'cid_with_return'
                        ? 'e.g., 1424107'
                        : lookupType === 'invoice'
                        ? 'e.g., ORD-10231 (loads timeline)'
                        : 'e.g., 15BAEB8A'
                    }
                    placeholderTextColor={SteadfastTheme.muted}
                    value={lookupValue}
                    onChangeText={setLookupValue}
                    onSubmitEditing={handleStatusLookup}
                    style={styles.inlineInput}
                  />
                  <Pressable
                    onPress={handleStatusLookup}
                    disabled={lookupLoading}
                    style={({ pressed }) => [
                      styles.emeraldSquareBtn,
                      pressed && { opacity: 0.82 },
                    ]}
                    accessibilityLabel="Track parcel"
                  >
                    {lookupLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <MaterialIcons name="search" size={21} color="#FFFFFF" />
                    )}
                  </Pressable>
                </View>

                {lookupMeta && lookupStatus ? (
                  <View
                    style={[
                      styles.statusResult,
                      {
                        backgroundColor: lookupMeta.bg,
                        borderColor: lookupMeta.border,
                      },
                    ]}
                  >
                    <SStatusBadge
                      label={lookupMeta.label}
                      color={lookupMeta.color}
                      bg="#FFFFFF"
                      border={lookupMeta.border}
                      showDot
                    />
                    <Text style={styles.statusResultDesc}>{lookupMeta.description}</Text>
                  </View>
                ) : null}

                {lookupTimeline && lookupTimeline.length > 0 ? (
                  <View style={styles.timelineBox}>
                    {lookupTimeline.map((ev, idx) => (
                      <View key={idx} style={styles.timelineRow}>
                        <View style={styles.timelineRailWrap}>
                          <View
                            style={[
                              styles.timelineDot,
                              idx === 0 && { backgroundColor: SteadfastTheme.primary },
                            ]}
                          />
                          {idx < lookupTimeline.length - 1 ? (
                            <View style={styles.timelineLine} />
                          ) : null}
                        </View>
                        <View style={{ flex: 1, paddingBottom: 10 }}>
                          <Text style={styles.timelineText}>{ev.text}</Text>
                          <Text style={styles.timelineTime}>
                            {new Date(ev.created_at).toLocaleString()}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </SCard>
            </View>
          ) : tab === 'overview' ? (
            /* ADMIN ANALYTICS TAB (matching 10.webp!) */
            <View style={{ gap: 14 }}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>LIVE PARCEL STATES</Text>
                <Pressable onPress={loadOverview} disabled={loadingOverview}>
                  <Text style={styles.inlineAction}>
                    {loadingOverview ? 'Loading…' : 'Refresh'}
                  </Text>
                </Pressable>
              </View>

              {parcelStates ? (
                <View style={styles.grid}>
                  <View style={styles.statBox}>
                    <View style={[styles.statIconBox, { backgroundColor: SteadfastTheme.infoContainer }]}>
                      <MaterialIcons name="schedule" size={18} color={SteadfastTheme.info} />
                    </View>
                    <Text style={[styles.statNum, SteadfastTheme.tabularNums]}>
                      {parcelStates.in_review.count}
                    </Text>
                    <Text style={styles.statLbl}>In Review</Text>
                    <Text style={[styles.statSub, SteadfastTheme.tabularNums]}>
                      {formatBDT(parcelStates.in_review.cod_amount)}
                    </Text>
                  </View>

                  <View style={styles.statBox}>
                    <View style={[styles.statIconBox, { backgroundColor: SteadfastTheme.primaryContainer }]}>
                      <MaterialIcons name="local-shipping" size={18} color={SteadfastTheme.primaryDark} />
                    </View>
                    <Text style={[styles.statNum, SteadfastTheme.tabularNums]}>
                      {parcelStates.delivery_processing.count}
                    </Text>
                    <Text style={styles.statLbl}>In Transit</Text>
                    <Text style={[styles.statSub, SteadfastTheme.tabularNums]}>
                      {formatBDT(parcelStates.delivery_processing.cod_amount)}
                    </Text>
                  </View>

                  <View style={styles.statBox}>
                    <View style={[styles.statIconBox, { backgroundColor: SteadfastTheme.successContainer }]}>
                      <MaterialIcons name="payments" size={18} color={SteadfastTheme.success} />
                    </View>
                    <Text style={[styles.statNum, SteadfastTheme.tabularNums]}>
                      {parcelStates.cod_processing.count}
                    </Text>
                    <Text style={styles.statLbl}>COD Processing</Text>
                    <Text style={[styles.statSub, SteadfastTheme.tabularNums]}>
                      {formatBDT(parcelStates.cod_processing.cod_amount)}
                    </Text>
                  </View>

                  <View style={styles.statBox}>
                    <View style={[styles.statIconBox, { backgroundColor: SteadfastTheme.warningContainer }]}>
                      <MaterialIcons name="assignment-return" size={18} color={SteadfastTheme.warning} />
                    </View>
                    <Text style={[styles.statNum, SteadfastTheme.tabularNums]}>
                      {parcelStates.return_requests.count}
                    </Text>
                    <Text style={styles.statLbl}>Hub Returns</Text>
                    <Text style={styles.statSub}>Pending answer</Text>
                  </View>
                </View>
              ) : (
                <SButton
                  label="Load SteadFast Analytics"
                  icon="bar-chart"
                  variant="mint"
                  loading={loadingOverview}
                  onPress={loadOverview}
                />
              )}

              {stats ? (
                <SCard>
                  <View style={styles.statsHeader}>
                    <Text style={styles.cardTitle}>Parcel Summary Stats</Text>
                    <Text style={styles.statsRange}>
                      {stats.from} → {stats.to}
                    </Text>
                  </View>

                  <View style={styles.kpiRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.kpiLbl}>PARCELS BOOKED</Text>
                      <Text style={[styles.kpiBig, SteadfastTheme.tabularNums]}>
                        {stats.total.count}
                      </Text>
                      <Text style={[styles.kpiSub, SteadfastTheme.tabularNums]}>
                        {formatBDT(stats.total.cod_amount)} COD
                      </Text>
                    </View>
                    <View style={styles.kpiDivider} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.kpiLbl}>DELIVERY RATE</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text
                          style={[
                            styles.kpiBig,
                            SteadfastTheme.tabularNums,
                            { color: SteadfastTheme.primary },
                          ]}
                        >
                          {stats.success_rate}%
                        </Text>
                        <SStatusBadge
                          label={`${stats.cancel_rate}% RTN`}
                          color={SteadfastTheme.error}
                          bg={SteadfastTheme.errorContainer}
                          border={SteadfastTheme.errorBorder}
                        />
                      </View>
                    </View>
                  </View>

                  <View style={styles.statsList}>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Delivered</Text>
                      <Text style={[styles.statsLineVal, SteadfastTheme.tabularNums]}>
                        {stats.delivered.count} · {formatBDT(stats.delivered.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Partial Delivered</Text>
                      <Text style={[styles.statsLineVal, SteadfastTheme.tabularNums]}>
                        {stats.partial.count} · {formatBDT(stats.partial.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Cancelled</Text>
                      <Text
                        style={[
                          styles.statsLineVal,
                          SteadfastTheme.tabularNums,
                          { color: SteadfastTheme.error },
                        ]}
                      >
                        {stats.cancelled.count} · {formatBDT(stats.cancelled.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>With Rider / Approval</Text>
                      <Text style={[styles.statsLineVal, SteadfastTheme.tabularNums]}>
                        {stats.pending.count + stats.approval.count}
                      </Text>
                    </View>
                  </View>
                </SCard>
              ) : null}
            </View>
          ) : (
            /* ADMIN PAYOUTS TAB */
            <View style={{ gap: 12 }}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>RECENT PAYOUTS</Text>
                <Pressable onPress={loadPayouts} disabled={loadingPayouts}>
                  <Text style={styles.inlineAction}>
                    {loadingPayouts ? 'Loading…' : 'Refresh'}
                  </Text>
                </Pressable>
              </View>

              {payments.length === 0 ? (
                <SButton
                  label="Load Payout History"
                  icon="account-balance-wallet"
                  variant="mint"
                  loading={loadingPayouts}
                  onPress={loadPayouts}
                />
              ) : (
                payments.map((p) => (
                  <SCard key={p.payment_id} style={{ padding: 14 }}>
                    <View style={styles.payoutRow}>
                      <View style={styles.payoutIconBox}>
                        <MaterialIcons name="payments" size={20} color={SteadfastTheme.primaryDark} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.payoutId}>{p.payment_id}</Text>
                        <Text style={styles.payoutSub}>
                          {p.method} · {p.paid_at || p.created_at}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={[styles.payoutAmt, SteadfastTheme.tabularNums]}>
                          {formatBDT(p.amount)}
                        </Text>
                        <SStatusBadge
                          label={p.status_label}
                          color={SteadfastTheme.success}
                          bg={SteadfastTheme.successContainer}
                          border={SteadfastTheme.successBorder}
                        />
                      </View>
                    </View>
                  </SCard>
                ))
              )}
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SteadfastTheme.primary,
  },
  headerKeyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: SteadfastTheme.radius.pill,
  },
  headerKeyText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  curvedSheet: {
    flex: 1,
    backgroundColor: SteadfastTheme.canvas,
    borderTopLeftRadius: SteadfastTheme.radius.xl,
    borderTopRightRadius: SteadfastTheme.radius.xl,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  scroll: {
    padding: SteadfastTheme.space.lg,
    paddingBottom: 42,
  },

  // Deep Forest Emerald Wallet Card
  walletCard: {
    backgroundColor: SteadfastTheme.primaryDeep,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    padding: 18,
    alignItems: 'center',
    boxShadow: SteadfastTheme.shadows.card,
  },
  walletLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  walletBalance: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 4,
    letterSpacing: -0.6,
  },
  walletSub: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.72)',
    marginTop: 4,
  },
  walletActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    width: '100%',
  },
  walletWhiteBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: SteadfastTheme.radius.sm,
  },
  walletWhiteBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  walletGhostBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: SteadfastTheme.radius.sm,
  },
  walletGhostBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  walletGhostIconBtn: {
    width: 40,
    height: 40,
    borderRadius: SteadfastTheme.radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: SteadfastTheme.radius.pill,
  },
  pingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#34D399',
  },
  pingText: {
    fontSize: 11.5,
    color: '#ECFDF5',
    fontWeight: '600',
  },

  // Tool Cards
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  cardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  cardSub: {
    fontSize: 12,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 1,
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inlineInput: {
    flex: 1,
    height: 46,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: SteadfastTheme.onSurface,
  },
  emeraldSquareBtn: {
    width: 46,
    height: 46,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  statusResult: {
    marginTop: 12,
    borderRadius: SteadfastTheme.radius.sm,
    borderWidth: 1,
    padding: 12,
    alignItems: 'flex-start',
    gap: 6,
  },
  statusResultDesc: {
    fontSize: 13,
    color: SteadfastTheme.onSurface,
    lineHeight: 18,
  },
  timelineBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  timelineRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timelineRailWrap: {
    alignItems: 'center',
    width: 14,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SteadfastTheme.primaryBorder,
    marginTop: 5,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: SteadfastTheme.divider,
    marginTop: 3,
  },
  timelineText: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurface,
  },
  timelineTime: {
    fontSize: 11.5,
    color: SteadfastTheme.muted,
    marginTop: 2,
  },

  // Analytics
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: SteadfastTheme.muted,
    letterSpacing: 0.6,
  },
  inlineAction: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statBox: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 14,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  statIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  statNum: {
    fontSize: 22,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  statLbl: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  statSub: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
    marginTop: 4,
  },
  statsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  statsRange: {
    fontSize: 11.5,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: SteadfastTheme.divider,
  },
  kpiDivider: {
    width: 1,
    height: 44,
    backgroundColor: SteadfastTheme.divider,
    marginHorizontal: 14,
  },
  kpiLbl: {
    fontSize: 10.5,
    fontWeight: '700',
    color: SteadfastTheme.muted,
    letterSpacing: 0.5,
  },
  kpiBig: {
    fontSize: 24,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
    marginTop: 2,
  },
  kpiSub: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.primaryDark,
    marginTop: 2,
  },
  statsList: {
    marginTop: 12,
    gap: 10,
  },
  statsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statsLineLbl: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurfaceVariant,
    fontWeight: '500',
  },
  statsLineVal: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },

  // Payouts
  payoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  payoutIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payoutId: {
    fontSize: 14.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  payoutSub: {
    fontSize: 12,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  payoutAmt: {
    fontSize: 16,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },

  // Courier Parcels Tab (In Transit, Delivered, Cancelled)
  parcelSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  parcelSearchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  parcelSearchInput: {
    flex: 1,
    fontSize: 14,
    color: SteadfastTheme.onSurface,
  },
  syncSquareBtn: {
    width: 44,
    height: 44,
    borderRadius: SteadfastTheme.radius.md,
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parcelFilterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  parcelCard: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 13,
    gap: 10,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  parcelTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  parcelIconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parcelName: {
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  parcelMeta: {
    fontSize: 12,
    color: SteadfastTheme.muted,
    marginTop: 1,
  },
  parcelCod: {
    fontSize: 15.5,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  parcelDetails: {
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderRadius: SteadfastTheme.radius.sm,
    padding: 10,
    gap: 5,
  },
  parcelDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  parcelPhone: {
    fontSize: 13.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  parcelMiniBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parcelMiniNeutralBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: SteadfastTheme.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parcelAddr: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    lineHeight: 17,
  },
  parcelItems: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  parcelFooter: {
    flexDirection: 'row',
    gap: 8,
  },
  parcelFooterMint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  parcelFooterMintText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onPrimaryContainer,
  },
  parcelFooterOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  parcelFooterOutlineText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
});
