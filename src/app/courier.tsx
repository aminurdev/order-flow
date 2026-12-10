import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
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
  SFilterPill,
  SHeader,
  SModalSheet,
  SSegmentedControl,
  SStatusBadge,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import {
  formatBDT,
  getDeliveryStatusMeta,
  SteadfastTheme,
} from '@/constants/steadfast-theme';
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

  const handleSwitchTab = (next: HubTab) => {
    setTab(next);
    if (next === 'overview' && !parcelStates && settings.hasSteadfastCredentials) {
      loadOverview();
    }
    if (next === 'payouts' && payments.length === 0 && settings.hasSteadfastCredentials) {
      loadPayouts();
    }
  };

  const lookupMeta = lookupStatus ? getDeliveryStatusMeta(lookupStatus) : null;

  return (
    <View style={styles.root}>
      <SHeader
        title="SteadFast Hub"
        subtitle={
          !isAdmin
            ? 'Delivery risk check & parcel tracking'
            : settings.hasSteadfastCredentials
            ? 'API v1 connected'
            : 'Configure API keys to unlock live tools'
        }
        onBack={() => router.back()}
        rightSlot={
          isAdmin ? (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setApiSheetOpen(true);
              }}
              style={({ pressed }) => [
                styles.headerKeyPill,
                pressed && { opacity: 0.8 },
              ]}
            >
              <MaterialIcons name="vpn-key" size={15} color={SteadfastTheme.primaryDark} />
              <Text style={styles.headerKeyText}>API Keys</Text>
            </Pressable>
          ) : null
        }
      />

      <View style={styles.curvedSheet}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {isAdmin ? (
            <SSegmentedControl<HubTab>
              value={tab}
              onChange={handleSwitchTab}
              options={[
                { key: 'tools', label: 'Risk & Track' },
                { key: 'overview', label: 'Analytics' },
                { key: 'payouts', label: 'Payouts' },
              ]}
              style={{ marginBottom: 14 }}
            />
          ) : null}

          {tab === 'tools' ? (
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

      {/* Admin SteadFast API Configuration Sheet */}
      <SModalSheet
        visible={apiSheetOpen}
        title="SteadFast API Keys"
        subtitle="From SteadFast Courier portal (API v1)"
        onClose={() => setApiSheetOpen(false)}
      >
        <STextField
          label="Api-Key"
          placeholder="Paste Api-Key"
          value={apiKey}
          onChangeText={setApiKey}
          autoCapitalize="none"
        />
        <STextField
          label="Secret-Key"
          placeholder="Paste Secret-Key"
          value={secretKey}
          onChangeText={setSecretKey}
          autoCapitalize="none"
          secureTextEntry
        />
        <STextField
          label="Base URL"
          value={baseUrl}
          onChangeText={setBaseUrl}
          autoCapitalize="none"
        />
        <View style={styles.twoCol}>
          <STextField
            label="Invoice Prefix"
            value={invoicePrefix}
            onChangeText={setInvoicePrefix}
            containerStyle={{ flex: 1 }}
          />
          <STextField
            label="Delivery Charge (৳)"
            value={deliveryCharge}
            onChangeText={setDeliveryCharge}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <SButton
          label="Save API Settings"
          icon="check-circle"
          loading={savingApi}
          onPress={handleSaveApiKeys}
          style={{ marginTop: 6 }}
        />
      </SModalSheet>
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
});
