import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import { ProductPicker } from '@/components/product-picker';
import {
  formatBDT,
  getDeliveryStatusMeta,
  GoogleTheme,
} from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  FraudCheckResult,
  Order,
  OrderProductItem,
  SteadFastTrackingEvent,
} from '@/types/models';
import { toEnglishDigits } from '@/utils/order-parser';

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin, products, settings, refreshOrders, showToast } = useApp();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [address, setAddress] = useState('');
  const [cod, setCod] = useState('');
  const [invoice, setInvoice] = useState('');
  const [note, setNote] = useState('');
  const [deliveryType, setDeliveryType] = useState<0 | 1>(0);
  const [exchange, setExchange] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<OrderProductItem[]>([]);
  const [manualText, setManualText] = useState('');

  const [saving, setSaving] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [syncingStatus, setSyncingStatus] = useState(false);
  const [fraudLoading, setFraudLoading] = useState(false);
  const [fraudResult, setFraudResult] = useState<FraudCheckResult | null>(null);

  // Tracking timeline
  const [timeline, setTimeline] = useState<SteadFastTrackingEvent[] | null>(null);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  // Return request modal (Admin)
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const hydrateForm = (o: Order) => {
    setName(o.recipient_name);
    setPhone(o.recipient_phone);
    setAltPhone(o.alternative_phone || '');
    setAddress(o.recipient_address);
    setCod(String(o.cod_amount));
    setInvoice(o.invoice);
    setNote(o.note || '');
    setDeliveryType(o.delivery_type === 1 ? 1 : 0);
    setExchange(Boolean(o.exchange));
    setSelectedProducts(o.products || []);
    setManualText(o.manualProductText || '');
  };

  const loadOrder = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await api.getOrder(String(id));
      setOrder(data);
      hydrateForm(data);
    } catch (err: any) {
      showToast(err?.message || 'Could not load order', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GoogleTheme.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.notFound}>Order not found</Text>
          <GButton label="Go Back" onPress={() => router.back()} style={{ marginTop: 12 }} />
        </View>
      </SafeAreaView>
    );
  }

  const isPlaced = order.status === 'placed';
  const canModify = !isPlaced || isAdmin;
  const statusMeta = isPlaced
    ? getDeliveryStatusMeta(order.delivery_status || 'in_review')
    : getDeliveryStatusMeta(null);

  const copyText = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value).catch(() => {});
    triggerHaptic('light');
    showToast(`${label} copied`, 'info');
  };

  const handleSaveEdit = async () => {
    if (!canModify) return;
    const cleanPhone = toEnglishDigits(phone).replace(/\D/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('880') && cleanPhone.length === 13
        ? cleanPhone.slice(2)
        : cleanPhone;

    if (!name.trim() || !/^01\d{9}$/.test(normalizedPhone) || !address.trim()) {
      showToast('Valid name, 11-digit 01 phone, and address are required', 'error');
      return;
    }
    const parsedCod = Number(toEnglishDigits(cod || '0'));
    if (Number.isNaN(parsedCod) || parsedCod < 0 || parsedCod > 1_000_000) {
      showToast('COD must be 0–1,000,000 BDT', 'error');
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateOrder({
        id: order._id,
        invoice: invoice.trim(),
        recipient_name: name.trim(),
        recipient_phone: normalizedPhone,
        alternative_phone: altPhone.trim(),
        recipient_address: address.trim(),
        cod_amount: parsedCod,
        delivery_type: deliveryType,
        exchange,
        products: selectedProducts,
        manualProductText: manualText.trim(),
        note: note.trim(),
      });
      setOrder(updated);
      hydrateForm(updated);
      setEditing(false);
      triggerHaptic('success');
      showToast('Order updated', 'success');
      await refreshOrders();
    } catch (err: any) {
      showToast(err?.message || 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!canModify) return;
    const execute = async () => {
      try {
        await api.deleteOrder(order._id);
        triggerHaptic('medium');
        showToast('Order deleted', 'info');
        await refreshOrders();
        router.back();
      } catch (err: any) {
        showToast(err?.message || 'Delete failed', 'error');
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Delete order ${order.invoice}?`)) {
        execute();
      }
      return;
    }

    Alert.alert('Delete Order', `Delete order for ${order.recipient_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: execute },
    ]);
  };

  const handlePlaceToSteadFast = () => {
    if (!isAdmin) return;
    const execute = async () => {
      setPlacing(true);
      try {
        const res = await api.steadfastPlaceOrder(order._id);
        setOrder(res.data);
        hydrateForm(res.data);
        setEditing(false);
        triggerHaptic('success');
        showToast(
          `Placed · ${res.data.tracking_code || res.data.consignment_id}`,
          'success'
        );
        await refreshOrders();
      } catch (err: any) {
        showToast(err?.message || 'SteadFast placement failed', 'error');
      } finally {
        setPlacing(false);
      }
    };

    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(`Place order ${order.invoice} to SteadFast Courier?`)
      ) {
        execute();
      }
      return;
    }

    Alert.alert(
      'Place to SteadFast',
      `Send ${order.recipient_name} (${formatBDT(order.cod_amount)}) to SteadFast Courier? Once placed, only Admin can edit it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Place Order', onPress: execute },
      ]
    );
  };

  const handleSyncStatus = async () => {
    if (!order.consignment_id && !order.tracking_code) return;
    setSyncingStatus(true);
    try {
      const res = await api.steadfastCheckStatus({
        type: order.consignment_id ? 'cid_with_return' : 'trackingCode',
        value: String(order.consignment_id || order.tracking_code),
        orderId: order._id,
      });
      if (res.order) setOrder(res.order);
      triggerHaptic('success');
      showToast(`Status: ${res.delivery_status}`, 'success');
      await refreshOrders();
    } catch (err: any) {
      showToast(err?.message || 'Status refresh failed', 'error');
    } finally {
      setSyncingStatus(false);
    }
  };

  const handleLoadTimeline = async () => {
    setLoadingTimeline(true);
    try {
      const events = await api.steadfastGetTrackings(order.invoice);
      setTimeline(events);
      triggerHaptic('light');
    } catch (err: any) {
      showToast(err?.message || 'Could not load timeline', 'error');
    } finally {
      setLoadingTimeline(false);
    }
  };

  const handleRequestReturn = async () => {
    setSubmittingReturn(true);
    try {
      await api.steadfastCreateReturnRequest({
        consignment_id: order.consignment_id || undefined,
        invoice: order.invoice,
        reason: returnReason.trim() || undefined,
      });
      triggerHaptic('success');
      setReturnModalOpen(false);
      setReturnReason('');
      showToast('Return request submitted to SteadFast', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Return request failed', 'error');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleFraudCheck = async () => {
    setFraudLoading(true);
    try {
      const data = await api.steadfastFraudCheck(order.recipient_phone);
      setFraudResult(data);
      triggerHaptic('light');
    } catch (err: any) {
      showToast(err?.message || 'Fraud check failed', 'error');
    } finally {
      setFraudLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Minimal Top Bar */}
      <View style={styles.appBar}>
        <Pressable onPress={() => router.back()} style={styles.navBtn} hitSlop={8}>
          <MaterialIcons name="arrow-back" size={22} color={GoogleTheme.onSurface} />
        </Pressable>

        <Pressable
          onPress={() => copyText(order.invoice, 'Invoice ID')}
          style={{ flex: 1 }}
        >
          <Text style={styles.appBarTitle} numberOfLines={1}>
            {order.invoice}
          </Text>
        </Pressable>

        {canModify && !editing ? (
          <View style={styles.barActions}>
            <Pressable onPress={() => setEditing(true)} style={styles.navBtn} hitSlop={6}>
              <MaterialIcons name="edit" size={20} color={GoogleTheme.onSurfaceVariant} />
            </Pressable>
            <Pressable onPress={handleDelete} style={styles.navBtn} hitSlop={6}>
              <MaterialIcons name="delete-outline" size={21} color={GoogleTheme.error} />
            </Pressable>
          </View>
        ) : editing ? (
          <Pressable
            onPress={() => {
              hydrateForm(order);
              setEditing(false);
            }}
            hitSlop={8}
          >
            <Text style={styles.cancelLink}>Cancel</Text>
          </Pressable>
        ) : (
          <View style={styles.lockPill}>
            <MaterialIcons name="lock" size={14} color={GoogleTheme.muted} />
            <Text style={styles.lockPillText}>Locked</Text>
          </View>
        )}
      </View>

      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {editing ? (
            <View>
              <GTextField label="Customer Name" value={name} onChangeText={setName} />
              <View style={styles.twoCol}>
                <GTextField
                  label="Phone (01…)"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  containerStyle={{ flex: 1 }}
                />
                <GTextField
                  label="Alt Phone (optional)"
                  value={altPhone}
                  onChangeText={setAltPhone}
                  keyboardType="phone-pad"
                  containerStyle={{ flex: 1 }}
                />
              </View>
              <GTextField
                label="Address"
                value={address}
                onChangeText={setAddress}
                multiline
                style={{ minHeight: 70 }}
              />
              <ProductPicker
                catalog={products}
                mode={settings.productInputMode}
                selectedProducts={selectedProducts}
                onChangeProducts={setSelectedProducts}
                manualText={manualText}
                onChangeManualText={setManualText}
              />
              <View style={styles.twoCol}>
                <GTextField
                  label="COD (৳)"
                  value={cod}
                  onChangeText={setCod}
                  keyboardType="numeric"
                  containerStyle={{ flex: 1 }}
                />
                <GTextField
                  label="Invoice"
                  value={invoice}
                  onChangeText={setInvoice}
                  editable={!isPlaced}
                  containerStyle={{ flex: 1 }}
                />
              </View>
              <GTextField label="Note" value={note} onChangeText={setNote} />

              <View style={styles.optionRow}>
                <GChip
                  label="Home Delivery"
                  selected={deliveryType === 0}
                  onPress={() => setDeliveryType(0)}
                />
                <GChip
                  label="Point Delivery"
                  selected={deliveryType === 1}
                  onPress={() => setDeliveryType(1)}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLbl}>Exchange parcel</Text>
                <Switch
                  value={exchange}
                  onValueChange={setExchange}
                  trackColor={{
                    false: GoogleTheme.outline,
                    true: GoogleTheme.primaryContainer,
                  }}
                  thumbColor={exchange ? GoogleTheme.primary : '#f4f3f4'}
                />
              </View>

              <GButton
                label="Save Changes"
                loading={saving}
                onPress={handleSaveEdit}
                style={{ marginTop: 8 }}
              />
            </View>
          ) : (
            <View>
              {/* Hero Summary */}
              <View style={styles.hero}>
                <View style={styles.statusRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                      <View style={[styles.dot, { backgroundColor: statusMeta.color }]} />
                      <Text style={[styles.statusText, { color: statusMeta.color }]}>
                        {statusMeta.label}
                      </Text>
                    </View>
                    {order.exchange ? (
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: GoogleTheme.purpleContainer },
                        ]}
                      >
                        <Text style={[styles.statusText, { color: GoogleTheme.purple }]}>
                          Exchange
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.codHero, GoogleTheme.tabularNums]} selectable>
                    {formatBDT(order.cod_amount)}
                  </Text>
                </View>

                <Text style={styles.customerName} selectable>
                  {order.recipient_name}
                </Text>

                <Pressable
                  onPress={() => copyText(order.recipient_phone, 'Phone')}
                  style={styles.phoneRow}
                >
                  <Text style={[styles.phoneText, GoogleTheme.tabularNums]} selectable>
                    {order.recipient_phone}
                  </Text>
                  {order.alternative_phone ? (
                    <Text style={[styles.altPhoneText, GoogleTheme.tabularNums]} selectable>
                      · {order.alternative_phone}
                    </Text>
                  ) : null}
                  <MaterialIcons name="content-copy" size={14} color={GoogleTheme.muted} />
                </Pressable>

                <Text style={styles.addressText} selectable>
                  {order.recipient_address}
                </Text>

                {order.note ? (
                  <Text style={styles.noteText} selectable>
                    Note: {order.note}
                  </Text>
                ) : null}

                {order.service_alert?.message ? (
                  <View style={styles.alertBox}>
                    <Text style={styles.alertText}>{order.service_alert.message}</Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={handleFraudCheck}
                  disabled={fraudLoading}
                  style={styles.fraudLinkBtn}
                >
                  <MaterialIcons
                    name="verified-user"
                    size={16}
                    color={GoogleTheme.primary}
                  />
                  <Text style={styles.fraudLinkText}>
                    {fraudLoading ? 'Checking SteadFast…' : 'Check Delivery History'}
                  </Text>
                </Pressable>

                {fraudResult ? (
                  <FraudBadgeCard
                    phone={order.recipient_phone}
                    result={fraudResult}
                    onDismiss={() => setFraudResult(null)}
                  />
                ) : null}
              </View>

              {/* Products Section */}
              {order.products.length > 0 || order.manualProductText ? (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>ITEMS</Text>
                  {order.products.map((item, idx) => (
                    <View key={`${item.productId}-${idx}`} style={styles.itemRow}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name} ×{item.quantity}
                      </Text>
                      <Text style={styles.itemPrice}>
                        {formatBDT(item.price * item.quantity)}
                      </Text>
                    </View>
                  ))}
                  {order.manualProductText ? (
                    <Text style={styles.manualItemText}>{order.manualProductText}</Text>
                  ) : null}
                </View>
              ) : null}

              {/* SteadFast Section */}
              {isPlaced ? (
                <View style={styles.section}>
                  <View style={styles.sectionTop}>
                    <Text style={styles.sectionLabel}>STEADFAST COURIER</Text>
                    <Pressable
                      onPress={handleSyncStatus}
                      disabled={syncingStatus}
                      hitSlop={8}
                    >
                      <Text style={styles.syncLink}>
                        {syncingStatus ? 'Syncing…' : 'Refresh status'}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.courierBox}>
                    <Pressable
                      onPress={() =>
                        copyText(String(order.consignment_id || ''), 'Consignment ID')
                      }
                      style={styles.courierCell}
                    >
                      <Text style={styles.courierLbl}>Consignment ID</Text>
                      <Text style={[styles.courierVal, GoogleTheme.tabularNums]} selectable>
                        #{order.consignment_id ?? '—'}
                      </Text>
                    </Pressable>
                    <View style={styles.courierDivider} />
                    <Pressable
                      onPress={() => copyText(order.tracking_code || '', 'Tracking Code')}
                      style={styles.courierCell}
                    >
                      <Text style={styles.courierLbl}>Tracking Code</Text>
                      <Text style={[styles.courierVal, GoogleTheme.tabularNums]} selectable>
                        {order.tracking_code || '—'}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.courierLinks}>
                    <Pressable
                      onPress={handleLoadTimeline}
                      disabled={loadingTimeline}
                      style={styles.inlineLinkBtn}
                    >
                      <Text style={styles.syncLink}>
                        {loadingTimeline ? 'Loading timeline…' : 'View timeline'}
                      </Text>
                    </Pressable>

                    {order.tracking_link ? (
                      <Pressable
                        onPress={() => Linking.openURL(order.tracking_link!).catch(() => {})}
                        style={styles.inlineLinkBtn}
                      >
                        <Text style={styles.syncLink}>Open tracking link</Text>
                      </Pressable>
                    ) : null}

                    {isAdmin && order.delivery_status !== 'delivered' ? (
                      <Pressable
                        onPress={() => setReturnModalOpen(true)}
                        style={styles.inlineLinkBtn}
                      >
                        <Text style={[styles.syncLink, { color: GoogleTheme.error }]}>
                          Request return
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {timeline ? (
                    <View style={styles.timelineWrap}>
                      {timeline.length === 0 ? (
                        <Text style={styles.timelineEmpty}>No tracking events yet.</Text>
                      ) : (
                        timeline.map((ev, idx) => (
                          <View key={idx} style={styles.timelineItem}>
                            <View style={styles.timelineDot} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.timelineText}>{ev.text}</Text>
                              <Text style={styles.timelineTime}>
                                {new Date(ev.created_at).toLocaleString()}
                              </Text>
                            </View>
                          </View>
                        ))
                      )}
                    </View>
                  ) : null}
                </View>
              ) : isAdmin ? (
                <View style={styles.placeWrap}>
                  <GButton
                    label="Place Order to SteadFast"
                    icon="local-shipping"
                    loading={placing}
                    onPress={handlePlaceToSteadFast}
                  />
                  <Text style={styles.placeHint}>
                    Locks editing for staff once sent to SteadFast.
                  </Text>
                </View>
              ) : null}

              <Text style={styles.footerMeta}>
                Created by {order.createdByName} ·{' '}
                {new Date(order.createdAt).toLocaleDateString()}
                {isPlaced && !isAdmin ? ' · Placed by Admin (read-only)' : ''}
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Admin Return Request Sheet */}
      <GModalSheet
        visible={returnModalOpen}
        title="Request Parcel Return"
        subtitle={`Consignment #${order.consignment_id} · ${order.invoice}`}
        onClose={() => setReturnModalOpen(false)}
      >
        <GTextField
          label="Reason (optional)"
          placeholder="e.g., Customer changed their mind"
          value={returnReason}
          onChangeText={setReturnReason}
          multiline
          style={{ minHeight: 80 }}
        />
        <GButton
          label="Submit Return Request"
          variant="danger"
          loading={submittingReturn}
          onPress={handleRequestReturn}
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFound: {
    fontSize: 16,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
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
    fontSize: 16,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  barActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cancelLink: {
    fontSize: 14.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
    paddingHorizontal: 8,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: GoogleTheme.surfaceVariant,
  },
  lockPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: GoogleTheme.muted,
  },
  scroll: {
    padding: 20,
    paddingBottom: 40,
  },
  hero: {
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  codHero: {
    fontSize: 22,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  customerName: {
    fontSize: 22,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.3,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  phoneText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  altPhoneText: {
    fontSize: 14,
    color: GoogleTheme.onSurfaceVariant,
  },
  addressText: {
    fontSize: 15,
    color: GoogleTheme.onSurfaceVariant,
    lineHeight: 22,
    marginTop: 10,
  },
  noteText: {
    fontSize: 14,
    color: GoogleTheme.muted,
    marginTop: 8,
  },
  alertBox: {
    backgroundColor: GoogleTheme.warningContainer,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  alertText: {
    fontSize: 13,
    color: GoogleTheme.onWarningContainer,
    lineHeight: 18,
  },
  fraudLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    alignSelf: 'flex-start',
  },
  fraudLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  section: {
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
  },
  sectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: GoogleTheme.muted,
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  syncLink: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  itemName: {
    flex: 1,
    fontSize: 15,
    color: GoogleTheme.onSurface,
  },
  itemPrice: {
    fontSize: 15,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  manualItemText: {
    fontSize: 14.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 4,
  },
  courierBox: {
    flexDirection: 'row',
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.md,
  },
  courierCell: {
    flex: 1,
  },
  courierDivider: {
    width: 1,
    backgroundColor: GoogleTheme.outlineVariant,
    marginHorizontal: 14,
  },
  courierLbl: {
    fontSize: 12,
    color: GoogleTheme.muted,
    marginBottom: 3,
  },
  courierVal: {
    fontSize: 15,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  courierLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 18,
    marginTop: 14,
  },
  inlineLinkBtn: {
    paddingVertical: 2,
  },
  timelineWrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: GoogleTheme.divider,
    gap: 12,
  },
  timelineEmpty: {
    fontSize: 13.5,
    color: GoogleTheme.muted,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GoogleTheme.primary,
    marginTop: 6,
  },
  timelineText: {
    fontSize: 14,
    color: GoogleTheme.onSurface,
    lineHeight: 20,
  },
  timelineTime: {
    fontSize: 12,
    color: GoogleTheme.muted,
    marginTop: 2,
  },
  placeWrap: {
    marginTop: 22,
  },
  placeHint: {
    fontSize: 12.5,
    color: GoogleTheme.muted,
    textAlign: 'center',
    marginTop: 8,
  },
  footerMeta: {
    fontSize: 12.5,
    color: GoogleTheme.muted,
    marginTop: 24,
    textAlign: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  optionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  switchLbl: {
    fontSize: 14.5,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
});
