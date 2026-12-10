import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  GButton,
  GEmptyState,
  GInlineError,
  GModalSheet,
  triggerHaptic,
} from '@/components/google-ui';
import {
  formatBDT,
  getDeliveryStatusMeta,
  GoogleTheme,
} from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { Order } from '@/types/models';

type FilterTab = 'all' | 'pending' | 'placed';

export default function OrdersScreen() {
  const {
    isAdmin,
    orders,
    loadingOrders,
    hasLoadedOrders,
    ordersError,
    refreshOrders,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [placingBulk, setPlacingBulk] = useState(false);
  const [bulkResults, setBulkResults] = useState<
    | {
        message: string;
        details: {
          invoice: string;
          status: 'success' | 'error';
          consignment_id?: number | null;
          tracking_code?: string | null;
          error?: string;
        }[];
      }
    | null
  >(null);

  const counts = useMemo(() => {
    let pending = 0;
    let placed = 0;
    for (const o of orders) {
      if (o.status === 'pending') pending++;
      else placed++;
    }
    return { all: orders.length, pending, placed };
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === 'pending' && o.status !== 'pending') return false;
      if (filter === 'placed' && o.status !== 'placed') return false;
      if (!q) return true;
      const prodNames = o.products.map((p) => p.name.toLowerCase()).join(' ');
      return (
        o.recipient_name.toLowerCase().includes(q) ||
        o.recipient_phone.includes(q) ||
        o.recipient_address.toLowerCase().includes(q) ||
        o.invoice.toLowerCase().includes(q) ||
        (o.tracking_code || '').toLowerCase().includes(q) ||
        String(o.consignment_id || '').includes(q) ||
        (o.manualProductText || '').toLowerCase().includes(q) ||
        prodNames.includes(q)
      );
    });
  }, [orders, filter, search]);

  const pendingVisibleIds = useMemo(
    () => filtered.filter((o) => o.status === 'pending').map((o) => o._id),
    [filtered]
  );

  const toggleSelect = (id: string) => {
    triggerHaptic('light');
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllPending = () => {
    triggerHaptic('light');
    if (selectedIds.length === pendingVisibleIds.length && pendingVisibleIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingVisibleIds.slice(0, 500));
    }
  };

  const handleBulkPlace = async () => {
    if (selectedIds.length === 0) return;

    const execute = async () => {
      setPlacingBulk(true);
      try {
        const res = await api.steadfastBulkPlace(selectedIds);
        triggerHaptic('success');
        setBulkResults({ message: res.message, details: res.details });
        setSelectedIds([]);
        setBulkMode(false);
        await refreshOrders();
      } catch (err: any) {
        showToast(err?.message || 'Bulk order placement failed', 'error');
      } finally {
        setPlacingBulk(false);
      }
    };

    if (process.env.EXPO_OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(`Place ${selectedIds.length} order(s) to SteadFast Courier?`)
      ) {
        execute();
      }
      return;
    }

    Alert.alert(
      'Place to SteadFast',
      `Send ${selectedIds.length} selected order(s) to SteadFast? Once placed, only Admin can edit them.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Place Orders', onPress: execute },
      ]
    );
  };

  const renderOrderRow = ({ item }: { item: Order }) => {
    const isPlaced = item.status === 'placed';
    const meta = isPlaced
      ? getDeliveryStatusMeta(item.delivery_status || 'in_review')
      : getDeliveryStatusMeta(null);
    const isSelected = selectedIds.includes(item._id);
    const canSelect = bulkMode && !isPlaced;

    const itemSummary = [
      ...item.products.map((p) => (p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name)),
      item.manualProductText?.trim(),
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <Pressable
        onPress={() => {
          if (canSelect) toggleSelect(item._id);
          else router.push(`/order/${item._id}`);
        }}
        onLongPress={() => {
          if (isAdmin && !isPlaced) {
            setBulkMode(true);
            toggleSelect(item._id);
          }
        }}
        style={({ pressed }) => [
          styles.row,
          isSelected && styles.rowSelected,
          pressed && { backgroundColor: GoogleTheme.canvas },
        ]}
      >
        {bulkMode ? (
          <MaterialIcons
            name={
              isPlaced
                ? 'lock-outline'
                : isSelected
                ? 'check-box'
                : 'check-box-outline-blank'
            }
            size={22}
            color={
              isPlaced
                ? GoogleTheme.muted
                : isSelected
                ? GoogleTheme.primary
                : GoogleTheme.outline
            }
            style={{ marginRight: 12, marginTop: 2 }}
          />
        ) : null}

        <View style={{ flex: 1 }}>
          {/* Line 1: Customer Name & COD Amount */}
          <View style={styles.rowTop}>
            <Text style={styles.customerName} numberOfLines={1}>
              {item.recipient_name}
            </Text>
            <Text style={[styles.codAmount, GoogleTheme.tabularNums]}>
              {formatBDT(item.cod_amount)}
            </Text>
          </View>

          {/* Line 2: Phone & Address */}
          <Text style={styles.subLine} numberOfLines={1}>
            {item.recipient_phone} · {item.recipient_address}
          </Text>

          {/* Line 3: Minimal Status + Product / Tracking */}
          <View style={styles.rowBottom}>
            <View style={styles.statusInline}>
              <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
              <Text style={[styles.statusLabel, { color: meta.color }]}>
                {meta.shortLabel}
              </Text>
              {isPlaced ? (
                <MaterialIcons
                  name="lock"
                  size={12}
                  color={GoogleTheme.muted}
                  style={{ marginLeft: 3 }}
                />
              ) : null}
            </View>

            <Text style={styles.metaRight} numberOfLines={1}>
              {isPlaced && item.tracking_code
                ? item.tracking_code
                : itemSummary || item.invoice}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Calm Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Orders</Text>
        <View style={styles.headerActions}>
          {isAdmin && counts.pending > 0 ? (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                if (bulkMode) {
                  setBulkMode(false);
                  setSelectedIds([]);
                } else {
                  setBulkMode(true);
                  setFilter('pending');
                }
              }}
              style={[styles.textBtn, bulkMode && styles.textBtnActive]}
            >
              <Text
                style={[
                  styles.textBtnLabel,
                  bulkMode && { color: GoogleTheme.onPrimary },
                ]}
              >
                {bulkMode ? 'Done' : 'Bulk Place'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push('/courier')}
            style={styles.iconBtn}
            hitSlop={6}
          >
            <MaterialIcons
              name="local-shipping"
              size={21}
              color={GoogleTheme.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </View>

      {/* Single Clean Google Search Pill */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <MaterialIcons name="search" size={20} color={GoogleTheme.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, phone, invoice…"
            placeholderTextColor={GoogleTheme.muted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <MaterialIcons name="close" size={18} color={GoogleTheme.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Clean 3-Tab Filter Strip */}
      <View style={styles.tabRow}>
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'pending', label: `Pending (${counts.pending})` },
            { key: 'placed', label: `Placed (${counts.placed})` },
          ] as { key: FilterTab; label: string }[]
        ).map((t) => {
          const active = filter === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                triggerHaptic('light');
                setFilter(t.key);
              }}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Slim Bulk Selection Bar (Admin only when active) */}
      {isAdmin && bulkMode ? (
        <View style={styles.bulkBar}>
          <Pressable onPress={selectAllPending} style={styles.selectAllBtn}>
            <MaterialIcons
              name={
                selectedIds.length === pendingVisibleIds.length &&
                pendingVisibleIds.length > 0
                  ? 'check-box'
                  : 'check-box-outline-blank'
              }
              size={20}
              color={GoogleTheme.primary}
            />
            <Text style={styles.selectAllText}>
              Select all ({pendingVisibleIds.length})
            </Text>
          </Pressable>
          <GButton
            label={`Place (${selectedIds.length})`}
            compact
            loading={placingBulk}
            disabled={selectedIds.length === 0}
            onPress={handleBulkPlace}
          />
        </View>
      ) : null}

      {/* Inline non-blocking error banner (4-state pattern) */}
      {ordersError ? (
        <GInlineError message={ordersError} onRetry={refreshOrders} />
      ) : null}

      {!hasLoadedOrders && loadingOrders ? (
        <View style={styles.initialLoader}>
          <ActivityIndicator size="large" color={GoogleTheme.primary} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          renderItem={renderOrderRow}
          contentInsetAdjustmentBehavior="automatic"
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={loadingOrders}
              onRefresh={refreshOrders}
              colors={[GoogleTheme.primary]}
            />
          }
          ListEmptyComponent={
            <GEmptyState
              icon={search ? 'search-off' : 'inbox'}
              title={search ? 'No matching orders' : 'No orders here'}
              subtitle={
                search
                  ? 'Try searching a different phone number or customer name.'
                  : 'Tap New Order below to paste or enter your first order.'
              }
              action={
                search ? (
                  <GButton
                    label="Clear Search"
                    variant="tonal"
                    compact
                    onPress={() => setSearch('')}
                  />
                ) : (
                  <GButton
                    label="Create Order"
                    icon="add"
                    onPress={() => router.push('/(tabs)/create')}
                  />
                )
              }
            />
          }
        />
      )}

      <GModalSheet
        visible={Boolean(bulkResults)}
        title="SteadFast Bulk Result"
        subtitle={bulkResults?.message}
        onClose={() => setBulkResults(null)}
      >
        <View style={{ gap: 8 }}>
          {bulkResults?.details.map((row, idx) => (
            <View key={`${row.invoice}-${idx}`} style={styles.resultRow}>
              <MaterialIcons
                name={row.status === 'success' ? 'check-circle' : 'error-outline'}
                size={20}
                color={
                  row.status === 'success' ? GoogleTheme.success : GoogleTheme.error
                }
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultInvoice}>{row.invoice}</Text>
                <Text style={styles.resultSub}>
                  {row.status === 'success'
                    ? `CID #${row.consignment_id} · ${row.tracking_code || ''}`
                    : row.error || 'Failed'}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <GButton
          label="Done"
          onPress={() => setBulkResults(null)}
          style={{ marginTop: 18 }}
        />
      </GModalSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: GoogleTheme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: GoogleTheme.primaryContainer,
  },
  textBtnActive: {
    backgroundColor: GoogleTheme.onSurface,
  },
  textBtnLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GoogleTheme.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.surfaceVariant,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: GoogleTheme.onSurface,
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
    gap: 8,
  },
  tabItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: GoogleTheme.primary,
  },
  tabText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
  },
  tabTextActive: {
    color: GoogleTheme.primary,
  },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: GoogleTheme.canvas,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  listContent: {
    paddingBottom: 24,
  },
  initialLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: GoogleTheme.surface,
  },
  rowSelected: {
    backgroundColor: GoogleTheme.primaryContainer + '55',
  },
  separator: {
    height: 1,
    backgroundColor: GoogleTheme.divider,
    marginLeft: 20,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  customerName: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  codAmount: {
    fontSize: 15.5,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  subLine: {
    fontSize: 13.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 3,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
    gap: 12,
  },
  statusInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  metaRight: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12.5,
    color: GoogleTheme.muted,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: GoogleTheme.canvas,
    borderRadius: 12,
  },
  resultInvoice: {
    fontSize: 14,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  resultSub: {
    fontSize: 12.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
});
