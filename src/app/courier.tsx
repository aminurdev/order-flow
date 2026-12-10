import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FraudBadgeCard,
  GButton,
  GChip,
  GModalSheet,
  GTextField,
  triggerHaptic,
} from '@/components/google-ui';
import {
  formatBDT,
  getDeliveryStatusMeta,
  GoogleTheme,
} from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  FraudCheckResult,
  SteadFastDeliveryStatus,
  SteadFastParcelStates,
  SteadFastPayment,
  SteadFastStats,
  SteadFastTrackingEvent,
} from '@/types/models';
import { toEnglishDigits } from '@/utils/order-parser';

type HubTab = 'tools' | 'overview' | 'payouts';

export default function SteadFastScreen() {
  const {
    isAdmin,
    settings,
    steadfastBalance,
    loadingBalance,
    refreshBalance,
    refreshOrders,
    updateSettings,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<HubTab>('tools');

  // Ping check
  const [pinging, setPinging] = useState(false);
  const [pingInfo, setPingInfo] = useState<string | null>(null);

  // Fraud check (new /fraud_check/score/{phone})
  const [fraudPhone, setFraudPhone] = useState('');
  const [fraudLoading, setFraudLoading] = useState(false);
  const [fraudResult, setFraudResult] = useState<{
    phone: string;
    data: FraudCheckResult;
  } | null>(null);

  // Tracking status + timeline
  const [lookupType, setLookupType] = useState<'cid_with_return' | 'invoice' | 'trackingCode'>(
    'cid_with_return'
  );
  const [lookupValue, setLookupValue] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<SteadFastDeliveryStatus | null>(null);
  const [lookupTimeline, setLookupTimeline] = useState<SteadFastTrackingEvent[] | null>(null);

  // Admin overview: Parcel States + Stats
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [parcelStates, setParcelStates] = useState<SteadFastParcelStates | null>(null);
  const [stats, setStats] = useState<SteadFastStats | null>(null);

  // Admin payouts
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [payments, setPayments] = useState<SteadFastPayment[]>([]);

  // Sync all
  const [syncingAll, setSyncingAll] = useState(false);

  // Admin API Keys modal
  const [apiSheetOpen, setApiSheetOpen] = useState(false);
  const [apiKey, setApiKey] = useState(settings.steadfastApiKey || '');
  const [secretKey, setSecretKey] = useState(settings.steadfastSecretKey || '');
  const [baseUrl, setBaseUrl] = useState(
    settings.steadfastBaseUrl || 'https://portal.packzy.com/api/v1'
  );
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix || 'ORD');
  const [deliveryCharge, setDeliveryCharge] = useState(
    String(settings.defaultDeliveryCharge ?? 0)
  );
  const [savingApi, setSavingApi] = useState(false);

  useEffect(() => {
    if (isAdmin) {
      setApiKey(settings.steadfastApiKey || '');
      setSecretKey(settings.steadfastSecretKey || '');
      setBaseUrl(settings.steadfastBaseUrl || 'https://portal.packzy.com/api/v1');
      setInvoicePrefix(settings.invoicePrefix || 'ORD');
      setDeliveryCharge(String(settings.defaultDeliveryCharge ?? 0));
    }
  }, [settings, isAdmin]);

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
    if (!/^01\d{9}$/.test(normalized)) {
      showToast('Enter an 11-digit phone starting with 01', 'error');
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
      triggerHaptic('success');
      showToast(res.message, 'success');
      await refreshOrders();
    } catch (err: any) {
      showToast(err?.message || 'Sync failed', 'error');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSaveApiKeys = async () => {
    setSavingApi(true);
    try {
      await updateSettings({
        steadfastApiKey: apiKey.trim(),
        steadfastSecretKey: secretKey.trim(),
        steadfastBaseUrl: baseUrl.trim() || 'https://portal.packzy.com/api/v1',
        invoicePrefix: invoicePrefix.trim() || 'ORD',
        defaultDeliveryCharge: Math.max(0, Number(deliveryCharge) || 0),
      });
      triggerHaptic('success');
      setApiSheetOpen(false);
      showToast('SteadFast API keys saved', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save API keys', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const lookupMeta = lookupStatus ? getDeliveryStatusMeta(lookupStatus) : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.appBar}>
        <Pressable onPress={() => router.back()} style={styles.navBtn} hitSlop={8}>
          <MaterialIcons name="arrow-back" size={22} color={GoogleTheme.onSurface} />
        </Pressable>
        <Text style={styles.appBarTitle}>SteadFast Courier</Text>
        {isAdmin ? (
          <Pressable onPress={() => setApiSheetOpen(true)} style={styles.keyBtn}>
            <MaterialIcons name="vpn-key" size={16} color={GoogleTheme.primary} />
            <Text style={styles.keyBtnText}>API Keys</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Clean Sub-Tabs for Admin */}
      {isAdmin ? (
        <View style={styles.tabRow}>
          {(
            [
              { key: 'tools', label: 'Check & Track' },
              { key: 'overview', label: 'Dashboard' },
              { key: 'payouts', label: 'Payouts' },
            ] as { key: HubTab; label: string }[]
          ).map((t) => (
            <Pressable
              key={t.key}
              onPress={() => {
                setTab(t.key);
                if (t.key === 'overview' && !parcelStates && settings.hasSteadfastCredentials) {
                  loadOverview();
                }
                if (t.key === 'payouts' && payments.length === 0 && settings.hasSteadfastCredentials) {
                  loadPayouts();
                }
              }}
              style={[styles.tabItem, tab === t.key && styles.tabItemActive]}
            >
              <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'tools' ? (
          <>
            {/* Admin Balance & Connectivity Card */}
            {isAdmin ? (
              <View style={styles.balanceCard}>
                <View style={styles.balanceRow}>
                  <View>
                    <Text style={styles.balanceLbl}>Current Balance</Text>
                    <Text style={[styles.balanceVal, GoogleTheme.tabularNums]} selectable>
                      {steadfastBalance !== null ? formatBDT(steadfastBalance) : '৳ —'}
                    </Text>
                  </View>
                  <GButton
                    label="Refresh"
                    variant="tonal"
                    compact
                    loading={loadingBalance}
                    onPress={refreshBalance}
                  />
                </View>

                <View style={styles.balanceActions}>
                  <GButton
                    label="Sync Orders"
                    icon="sync"
                    variant="outlined"
                    compact
                    loading={syncingAll}
                    onPress={handleSyncAll}
                    style={{ flex: 1 }}
                  />
                  <GButton
                    label={pinging ? 'Pinging…' : 'Ping API'}
                    icon="wifi-tethering"
                    variant="outlined"
                    compact
                    loading={pinging}
                    onPress={handlePing}
                  />
                </View>
                {pingInfo ? <Text style={styles.pingText}>{pingInfo}</Text> : null}
              </View>
            ) : null}

            {/* Fraud Check Section (/fraud_check/score/{phone}) */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Customer Delivery Record</Text>
              <GTextField
                placeholder="01712345678"
                value={fraudPhone}
                onChangeText={setFraudPhone}
                keyboardType="phone-pad"
                onSubmitEditing={handleFraudCheck}
                rightSlot={
                  <Pressable onPress={handleFraudCheck} disabled={fraudLoading} hitSlop={8}>
                    <Text style={styles.inlineAction}>
                      {fraudLoading ? 'Checking…' : 'Check'}
                    </Text>
                  </Pressable>
                }
              />
              {fraudResult ? (
                <FraudBadgeCard
                  phone={fraudResult.phone}
                  result={fraudResult.data}
                  onDismiss={() => setFraudResult(null)}
                />
              ) : null}
            </View>

            {/* Live Status & Return Status Lookup */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Track Delivery Status</Text>
              <View style={styles.chipRow}>
                <GChip
                  label="Consignment ID"
                  selected={lookupType === 'cid_with_return'}
                  onPress={() => setLookupType('cid_with_return')}
                />
                <GChip
                  label="Invoice"
                  selected={lookupType === 'invoice'}
                  onPress={() => setLookupType('invoice')}
                />
                <GChip
                  label="Tracking Code"
                  selected={lookupType === 'trackingCode'}
                  onPress={() => setLookupType('trackingCode')}
                />
              </View>
              <GTextField
                placeholder={
                  lookupType === 'cid_with_return'
                    ? 'e.g., 1424107'
                    : lookupType === 'invoice'
                    ? 'e.g., ORD-10231 (also loads timeline)'
                    : 'e.g., 15BAEB8A'
                }
                value={lookupValue}
                onChangeText={setLookupValue}
                onSubmitEditing={handleStatusLookup}
                rightSlot={
                  <Pressable onPress={handleStatusLookup} disabled={lookupLoading} hitSlop={8}>
                    <Text style={styles.inlineAction}>
                      {lookupLoading ? 'Checking…' : 'Track'}
                    </Text>
                  </Pressable>
                }
              />
              {lookupMeta && lookupStatus ? (
                <View style={[styles.statusResult, { backgroundColor: lookupMeta.bg }]}>
                  <Text style={[styles.statusResultTitle, { color: lookupMeta.color }]}>
                    {lookupMeta.label}
                  </Text>
                  <Text style={styles.statusResultDesc}>{lookupMeta.description}</Text>
                </View>
              ) : null}

              {lookupTimeline && lookupTimeline.length > 0 ? (
                <View style={styles.timelineBox}>
                  {lookupTimeline.map((ev, idx) => (
                    <View key={idx} style={styles.timelineRow}>
                      <View style={styles.timelineDot} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.timelineText}>{ev.text}</Text>
                        <Text style={styles.timelineTime}>
                          {new Date(ev.created_at).toLocaleString()}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </>
        ) : tab === 'overview' ? (
          /* ADMIN LIVE PARCEL STATES + 30-DAY STATS */
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Live Parcel States</Text>
              <Pressable onPress={loadOverview} disabled={loadingOverview}>
                <Text style={styles.inlineAction}>
                  {loadingOverview ? 'Loading…' : 'Refresh'}
                </Text>
              </Pressable>
            </View>

            {parcelStates ? (
              <View style={styles.grid}>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{parcelStates.in_review.count}</Text>
                  <Text style={styles.statLbl}>In Review</Text>
                  <Text style={styles.statSub}>
                    {formatBDT(parcelStates.in_review.cod_amount)}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>
                    {parcelStates.delivery_processing.count}
                  </Text>
                  <Text style={styles.statLbl}>In Transit</Text>
                  <Text style={styles.statSub}>
                    {formatBDT(parcelStates.delivery_processing.cod_amount)}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{parcelStates.cod_processing.count}</Text>
                  <Text style={styles.statLbl}>COD Processing</Text>
                  <Text style={styles.statSub}>
                    {formatBDT(parcelStates.cod_processing.cod_amount)}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{parcelStates.return_requests.count}</Text>
                  <Text style={styles.statLbl}>Hub Returns</Text>
                  <Text style={styles.statSub}>Pending answer</Text>
                </View>
              </View>
            ) : (
              <GButton
                label="Load SteadFast Dashboard"
                variant="tonal"
                loading={loadingOverview}
                onPress={loadOverview}
              />
            )}

            {stats ? (
              <View style={[styles.section, { marginTop: 24 }]}>
                <Text style={styles.sectionTitle}>
                  Last 30 Days ({stats.from} → {stats.to})
                </Text>
                <View style={styles.statsCard}>
                  <View style={styles.statsTopRow}>
                    <View>
                      <Text style={styles.balanceLbl}>Success Rate</Text>
                      <Text style={[styles.balanceVal, { color: GoogleTheme.success }]}>
                        {stats.success_rate}%
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.balanceLbl}>Total Booked</Text>
                      <Text style={styles.balanceVal}>{stats.total.count}</Text>
                    </View>
                  </View>

                  <View style={styles.statsList}>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Delivered</Text>
                      <Text style={styles.statsLineVal}>
                        {stats.delivered.count} · {formatBDT(stats.delivered.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Partial</Text>
                      <Text style={styles.statsLineVal}>
                        {stats.partial.count} · {formatBDT(stats.partial.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>Cancelled ({stats.cancel_rate}%)</Text>
                      <Text style={[styles.statsLineVal, { color: GoogleTheme.error }]}>
                        {stats.cancelled.count} · {formatBDT(stats.cancelled.cod_amount)}
                      </Text>
                    </View>
                    <View style={styles.statsLine}>
                      <Text style={styles.statsLineLbl}>With Rider / Approval</Text>
                      <Text style={styles.statsLineVal}>
                        {stats.pending.count + stats.approval.count}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          /* ADMIN PAYOUTS (/payments) */
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Payouts</Text>
              <Pressable onPress={loadPayouts} disabled={loadingPayouts}>
                <Text style={styles.inlineAction}>
                  {loadingPayouts ? 'Loading…' : 'Refresh'}
                </Text>
              </Pressable>
            </View>

            {payments.length === 0 ? (
              <GButton
                label="Load Payout History"
                variant="tonal"
                loading={loadingPayouts}
                onPress={loadPayouts}
              />
            ) : (
              <View style={{ gap: 10 }}>
                {payments.map((p) => (
                  <View key={p.payment_id} style={styles.payoutRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.payoutId}>{p.payment_id}</Text>
                      <Text style={styles.payoutSub}>
                        {p.method} · {p.paid_at || p.created_at}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.payoutAmt}>{formatBDT(p.amount)}</Text>
                      <Text style={styles.payoutStatus}>{p.status_label}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Admin SteadFast API Configuration Sheet */}
      <GModalSheet
        visible={apiSheetOpen}
        title="SteadFast API Keys"
        subtitle="From SteadFast Courier portal (API v1)"
        onClose={() => setApiSheetOpen(false)}
      >
        <GTextField
          label="Api-Key"
          placeholder="Paste Api-Key"
          value={apiKey}
          onChangeText={setApiKey}
          autoCapitalize="none"
        />
        <GTextField
          label="Secret-Key"
          placeholder="Paste Secret-Key"
          value={secretKey}
          onChangeText={setSecretKey}
          autoCapitalize="none"
          secureTextEntry
        />
        <GTextField
          label="Base URL"
          value={baseUrl}
          onChangeText={setBaseUrl}
          autoCapitalize="none"
        />
        <View style={styles.twoCol}>
          <GTextField
            label="Invoice Prefix"
            value={invoicePrefix}
            onChangeText={setInvoicePrefix}
            containerStyle={{ flex: 1 }}
          />
          <GTextField
            label="Delivery Charge (৳)"
            value={deliveryCharge}
            onChangeText={setDeliveryCharge}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <GButton
          label="Save API Settings"
          loading={savingApi}
          onPress={handleSaveApiKeys}
          style={{ marginTop: 6 }}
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
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
    gap: 8,
  },
  navBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appBarTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  keyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: GoogleTheme.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  keyBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.primary,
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
  scroll: {
    padding: 20,
    paddingBottom: 40,
  },
  balanceCard: {
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.lg,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.lg,
    marginBottom: GoogleTheme.space.xl,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  balanceLbl: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
  },
  balanceVal: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    marginTop: 2,
  },
  balanceActions: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 8,
  },
  pingText: {
    fontSize: 12,
    color: GoogleTheme.success,
    fontWeight: '600',
    marginTop: 10,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    marginBottom: 10,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  inlineAction: {
    fontSize: 14,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  statusResult: {
    borderRadius: 14,
    padding: 14,
  },
  statusResultTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusResultDesc: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 3,
  },
  timelineBox: {
    marginTop: 14,
    gap: 10,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: GoogleTheme.primary,
    marginTop: 6,
  },
  timelineText: {
    fontSize: 13.5,
    color: GoogleTheme.onSurface,
  },
  timelineTime: {
    fontSize: 12,
    color: GoogleTheme.muted,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statBox: {
    width: '48%',
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.md,
  },
  statNum: {
    fontSize: 22,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  statLbl: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  statSub: {
    fontSize: 12,
    color: GoogleTheme.muted,
    marginTop: 2,
  },
  statsCard: {
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.lg,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.lg,
  },
  statsTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.outlineVariant,
  },
  statsList: {
    marginTop: 10,
    gap: 8,
  },
  statsLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statsLineLbl: {
    fontSize: 14,
    color: GoogleTheme.onSurfaceVariant,
  },
  statsLineVal: {
    fontSize: 14,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  payoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.md,
    gap: GoogleTheme.space.md,
  },
  payoutId: {
    fontSize: 15,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  payoutSub: {
    fontSize: 12.5,
    color: GoogleTheme.muted,
    marginTop: 2,
  },
  payoutAmt: {
    fontSize: 15.5,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  payoutStatus: {
    fontSize: 12,
    fontWeight: '600',
    color: GoogleTheme.success,
    marginTop: 2,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
});
