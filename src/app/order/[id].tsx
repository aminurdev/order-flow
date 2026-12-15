import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { ProductPicker } from '@/components/product-picker';
import {
  FraudBadgeCard,
  SButton,
  SCard,
  SConfirmModal,
  SHeader,
  SModalSheet,
  SSegmentedControl,
  SSkeleton,
  SSkeletonGroup,
  SStatusBadge,
  STextField,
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
import { localDb } from '@/services/local-db';
import {
  FraudCheckResult,
  Order,
  OrderProductItem,
  SteadFastTrackingEvent,
} from '@/types/models';
import { toEnglishDigits } from '@/utils/order-parser';

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    user,
    isAdmin,
    isTestMode,
    orders,
    drafts,
    products,
    settings,
    updateOrderLocal,
    deleteOrderLocal,
    updateDraftLocal,
    deleteDraftLocal,
    verifyDraftToOrder,
    upsertOrdersCache,
    showToast,
  } = useApp();

  const cachedOrder =
    drafts.find((d) => d._id === String(id)) ||
    orders.find((o) => o._id === String(id)) ||
    null;
  const [order, setOrder] = useState<Order | null>(cachedOrder);
  const [loading, setLoading] = useState(!cachedOrder);
  const [editing, setEditing] = useState(false);
  const [verifyingDraft, setVerifyingDraft] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [address, setAddress] = useState('');
  const [cod, setCod] = useState('');
  const [weightInput, setWeightInput] = useState('');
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

  const [timeline, setTimeline] = useState<SteadFastTrackingEvent[] | null>(null);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmPlaceOpen, setConfirmPlaceOpen] = useState(false);

  const hydrateForm = (o: Order) => {
    setName(o.recipient_name);
    setPhone(o.recipient_phone);
    setAltPhone(o.alternative_phone || '');
    setAddress(o.recipient_address);
    setCod(String(o.cod_amount));
    setWeightInput(String(o.weight ?? settings.defaultOrderWeight ?? 0.5));
    setInvoice(o.invoice);
    setNote(o.note || '');
    setDeliveryType(o.delivery_type === 1 ? 1 : 0);
    setExchange(Boolean(o.exchange));
    setSelectedProducts(o.products || []);
    setManualText(o.manualProductText || '');
  };

  const loadOrder = useCallback(async () => {
    if (!id) return;
    const targetId = String(id);

    // 1. Instant hit from local drafts or orders in memory (0ms latency)
    const fromMem =
      drafts.find((d) => d._id === targetId) || orders.find((o) => o._id === targetId);
    if (fromMem) {
      setOrder(fromMem);
      hydrateForm(fromMem);
      setLoading(false);
      return;
    }

    const fromDisk =
      (await localDb.getDraftById(targetId).catch(() => null)) ||
      (await localDb.getOrderById(targetId).catch(() => null));
    if (fromDisk) {
      setOrder(fromDisk);
      hydrateForm(fromDisk);
      setLoading(false);
      return;
    }

    // 2. Fallback to remote API only if not in local cache
    setLoading(true);
    try {
      const data = await api.getOrder(targetId);
      setOrder(data);
      hydrateForm(data);
      await upsertOrdersCache([data]);
    } catch (err: any) {
      showToast(err?.message || 'Could not load order', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, drafts, orders, upsertOrdersCache, showToast]);

  useEffect(() => {
    if (!editing) {
      loadOrder();
    }
  }, [loadOrder, editing]);

  if (loading) {
    return (
      <View style={styles.root}>
        <SHeader title="Order Details" onBack={() => router.back()} />
        <View style={styles.curvedSheet}>
          <ScrollView
            contentContainerStyle={{ padding: SteadfastTheme.space.lg, gap: 12, paddingBottom: 32 }}
            showsVerticalScrollIndicator={false}
          >
            <SSkeletonGroup style={{ gap: 12 }}>
              <SCard>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ gap: 6, flex: 1 }}>
                    <SSkeleton width={110} height={22} radius={999} />
                    <SSkeleton width="58%" height={18} radius={6} />
                    <SSkeleton width="40%" height={13} radius={5} />
                  </View>
                  <SSkeleton width={82} height={26} radius={8} />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                  <SSkeleton height={40} radius={SteadfastTheme.radius.sm} style={{ flex: 1 }} />
                  <SSkeleton height={40} radius={SteadfastTheme.radius.sm} style={{ flex: 1 }} />
                </View>
              </SCard>

              <SCard>
                <SSkeleton width={130} height={14} radius={5} style={{ marginBottom: 12 }} />
                <View style={{ gap: 10 }}>
                  <SSkeleton width="72%" height={15} radius={6} />
                  <SSkeleton width="52%" height={14} radius={5} />
                  <SSkeleton width="94%" height={13} radius={5} />
                  <SSkeleton width="68%" height={13} radius={5} />
                </View>
              </SCard>

              <SCard>
                <SSkeleton width={100} height={14} radius={5} style={{ marginBottom: 12 }} />
                <View style={{ gap: 8 }}>
                  <SSkeleton width="80%" height={14} radius={5} />
                  <SSkeleton width="55%" height={13} radius={5} />
                </View>
              </SCard>
            </SSkeletonGroup>
          </ScrollView>
        </View>
      </View>
    );
  }

  if (!order) {
    return (
      <View style={styles.root}>
        <SHeader title="Order Details" onBack={() => router.back()} />
        <View style={[styles.curvedSheet, styles.center]}>
          <Text style={styles.notFound}>Order not found</Text>
          <SButton label="Go Back" onPress={() => router.back()} style={{ marginTop: 14 }} />
        </View>
      </View>
    );
  }

  const isDraft = order.status === 'draft';
  const isPlaced = order.status === 'placed';
  const isOwner = Boolean(user?._id && order.createdBy === user._id);
  const canModify = isTestMode || isDraft || isAdmin || (!isPlaced && isOwner);
  const canDelete = isTestMode || (!isPlaced && (isDraft || isAdmin || isOwner));
  const displayWeight = order.weight ?? settings.defaultOrderWeight ?? 0.5;
  const addedAgo = formatRelativeTime(order.createdAt);
  const addedByLabel = isOwner ? 'You' : order.createdByName || 'Staff';
  const statusMeta = isDraft
    ? {
        label: 'Not Submitted',
        shortLabel: 'Pending',
        color: SteadfastTheme.warning,
        bg: SteadfastTheme.warningContainer,
        border: SteadfastTheme.warningBorder,
      }
    : isPlaced
    ? getDeliveryStatusMeta(order.delivery_status || 'in_review')
    : getDeliveryStatusMeta(null);

  const copyText = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value).catch(() => {});
    triggerHaptic('light');
    showToast(`${label} copied`, 'info');
  };

  const copyFullCustomer = () => {
    const summary = [
      order.recipient_name,
      order.recipient_phone,
      order.recipient_address,
      `COD: ${formatBDT(order.cod_amount)}`,
    ]
      .filter(Boolean)
      .join('\n');
    copyText(summary, 'Order info');
  };

  const handleSaveEdit = async () => {
    if (!canModify) return;
    const cleanPhone = toEnglishDigits(phone).replace(/\D/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('880') && cleanPhone.length === 13
        ? cleanPhone.slice(2)
        : cleanPhone;

    if (!isTestMode && (!name.trim() || !/^01\d{9}$/.test(normalizedPhone) || !address.trim())) {
      showToast('Valid name, 11-digit 01 phone, and address are required', 'error');
      return;
    }
    if (isTestMode && !name.trim()) {
      showToast('Customer name is required', 'error');
      return;
    }
    const parsedCod = Number(toEnglishDigits(cod || '0'));
    if (Number.isNaN(parsedCod) || parsedCod < 0 || parsedCod > 1_000_000) {
      showToast('COD must be 0–1,000,000 BDT', 'error');
      return;
    }
    const rawWeight = toEnglishDigits(weightInput).replace(',', '.').trim();
    const parsedWeight = rawWeight
      ? Number(rawWeight)
      : Number(settings.defaultOrderWeight ?? 0.5);
    if (Number.isNaN(parsedWeight) || parsedWeight <= 0 || parsedWeight > 1000) {
      showToast('Weight must be between 0.01 and 1000 kg', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: order._id,
        invoice: invoice.trim(),
        recipient_name: name.trim(),
        recipient_phone: normalizedPhone || phone.trim(),
        alternative_phone: altPhone.trim(),
        recipient_address: address.trim(),
        cod_amount: parsedCod,
        weight: Math.round(parsedWeight * 1000) / 1000,
        delivery_type: deliveryType,
        exchange,
        products: selectedProducts,
        manualProductText: manualText.trim(),
        note: note.trim(),
      };
      const updated = isDraft
        ? await updateDraftLocal(payload)
        : await updateOrderLocal(payload);
      if (updated) {
        setOrder(updated);
        hydrateForm(updated);
      }
      setEditing(false);
      triggerHaptic('success');
      showToast(isDraft ? 'Draft updated' : 'Order updated', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyDraft = async () => {
    if (!isDraft || verifyingDraft) return;
    setVerifyingDraft(true);
    try {
      const submitted = await verifyDraftToOrder(order._id);
      if (submitted) {
        setOrder(submitted);
        hydrateForm(submitted);
      }
      setEditing(false);
      triggerHaptic('success');
      showToast('Order submitted', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not verify draft', 'error');
    } finally {
      setVerifyingDraft(false);
    }
  };

  const handleDelete = () => {
    if (!canDelete) return;
    setConfirmDeleteOpen(true);
  };

  const executeDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    try {
      if (isDraft) {
        await deleteDraftLocal(order._id);
      } else {
        await deleteOrderLocal(order._id);
      }
      setConfirmDeleteOpen(false);
      triggerHaptic('medium');
      showToast(isDraft ? 'Draft deleted' : 'Order deleted', 'info');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handlePlaceToSteadFast = () => {
    if (!isAdmin) return;
    setConfirmPlaceOpen(true);
  };

  const executePlaceToSteadFast = async () => {
    if (!isAdmin) return;
    setPlacing(true);
    try {
      const res = await api.steadfastPlaceOrder(order._id);
      setOrder(res.data);
      hydrateForm(res.data);
      setEditing(false);
      setConfirmPlaceOpen(false);
      await upsertOrdersCache([res.data]);
      triggerHaptic('success');
      showToast(
        `Submitted · ${res.data.tracking_code || `CN#${res.data.consignment_id}`}`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'SteadFast placement failed', 'error');
    } finally {
      setPlacing(false);
    }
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
      if (res.order) {
        setOrder(res.order);
        await upsertOrdersCache([res.order]);
      }
      triggerHaptic('success');
      showToast(`Status: ${getDeliveryStatusMeta(res.delivery_status).label}`, 'success');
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
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Fraud check failed', 'error');
    } finally {
      setFraudLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <SHeader
        title={order.recipient_name}
        subtitle={`Added by ${addedByLabel}${addedAgo ? ` · ${addedAgo}` : ''}`}
        onBack={() => router.back()}
        onTitlePress={() => copyText(order.invoice, 'Invoice ID')}
        rightSlot={
          canModify && !editing ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit order"
                onPress={() => {
                  triggerHaptic('light');
                  setEditing(true);
                }}
                style={styles.headerBtn}
                hitSlop={6}
              >
                <MaterialIcons name="edit" size={19} color="#FFFFFF" />
              </Pressable>
              {canDelete ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Delete order"
                  onPress={handleDelete}
                  style={[styles.headerBtn, styles.headerBtnDanger]}
                  hitSlop={6}
                >
                  <MaterialIcons name="delete-outline" size={19} color="#FFFFFF" />
                </Pressable>
              ) : null}
            </View>
          ) : editing ? (
            <Pressable
              onPress={() => {
                hydrateForm(order);
                setEditing(false);
              }}
              style={styles.headerCancelPill}
              hitSlop={8}
            >
              <Text style={styles.headerCancelText}>Cancel</Text>
            </Pressable>
          ) : (
            <View style={styles.headerLockPill}>
              <MaterialIcons name="lock" size={13} color="#FFFFFF" />
              <Text style={styles.headerLockText}>
                {isPlaced ? 'Locked' : 'Read-only'}
              </Text>
            </View>
          )
        }
      />

      <View style={styles.curvedSheet}>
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
              <View style={{ gap: 14 }}>
                <SCard>
                  <Text style={styles.cardTitle}>Edit Recipient</Text>
                  <STextField label="Customer Name" value={name} onChangeText={setName} />
                  <View style={styles.twoCol}>
                    <STextField
                      label="Phone (01…)"
                      value={phone}
                      onChangeText={setPhone}
                      keyboardType="phone-pad"
                      containerStyle={{ flex: 1 }}
                    />
                    <STextField
                      label="Alt Phone"
                      value={altPhone}
                      onChangeText={setAltPhone}
                      keyboardType="phone-pad"
                      containerStyle={{ flex: 1 }}
                    />
                  </View>
                  <STextField
                    label="Address"
                    value={address}
                    onChangeText={setAddress}
                    multiline
                    style={{ minHeight: 70 }}
                    containerStyle={{ marginBottom: 0 }}
                  />
                </SCard>

                <SCard>
                  <Text style={styles.cardTitle}>Items, COD & Delivery</Text>
                  <ProductPicker
                    catalog={products}
                    mode={settings.productInputMode}
                    selectedProducts={selectedProducts}
                    onChangeProducts={setSelectedProducts}
                    manualText={manualText}
                    onChangeManualText={setManualText}
                  />
                  <View style={styles.twoCol}>
                    <STextField
                      label="COD (৳)"
                      value={cod}
                      onChangeText={setCod}
                      keyboardType="numeric"
                      containerStyle={{ flex: 1 }}
                    />
                    <STextField
                      label="Weight (kg)"
                      placeholder="0.5"
                      value={weightInput}
                      onChangeText={setWeightInput}
                      keyboardType="decimal-pad"
                      containerStyle={{ flex: 1 }}
                    />
                  </View>

                  <STextField
                    label="Invoice"
                    value={invoice}
                    onChangeText={setInvoice}
                    editable={isTestMode || !isPlaced}
                  />

                  <STextField
                    label="Delivery Note"
                    placeholder="Optional note for rider"
                    value={note}
                    onChangeText={setNote}
                  />

                  <SSegmentedControl<'0' | '1'>
                    value={String(deliveryType) as '0' | '1'}
                    onChange={(v) => setDeliveryType(v === '1' ? 1 : 0)}
                    options={[
                      { key: '0', label: 'Home Delivery', icon: 'home' },
                      { key: '1', label: 'Point Delivery', icon: 'store' },
                    ]}
                    style={{ marginBottom: 10 }}
                  />

                  <View style={styles.switchRow}>
                    <Text style={styles.switchLbl}>Exchange parcel</Text>
                    <Switch
                      value={exchange}
                      onValueChange={setExchange}
                      trackColor={{
                        false: SteadfastTheme.outline,
                        true: SteadfastTheme.primaryBorder,
                      }}
                      thumbColor={exchange ? SteadfastTheme.primary : '#f4f3f4'}
                    />
                  </View>
                </SCard>

                <SButton
                  label="Save Changes"
                  icon="check-circle"
                  loading={saving}
                  onPress={handleSaveEdit}
                />
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {/* Hero Parcel Card */}
                <SCard>
                  <View style={styles.statusRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                      <SStatusBadge
                        label={statusMeta.label}
                        color={statusMeta.color}
                        bg={statusMeta.bg}
                        border={statusMeta.border}
                        showDot
                      />
                      {order.exchange ? (
                        <SStatusBadge
                          label="Exchange"
                          color={SteadfastTheme.purple}
                          bg={SteadfastTheme.purpleContainer}
                          border={SteadfastTheme.purpleBorder}
                        />
                      ) : null}
                      {order.delivery_type === 1 ? (
                        <SStatusBadge
                          label="Point Delivery"
                          color={SteadfastTheme.teal}
                          bg={SteadfastTheme.tealContainer}
                          border={SteadfastTheme.tealBorder}
                        />
                      ) : null}
                      <SStatusBadge
                        label={`${displayWeight} kg`}
                        icon="scale"
                        color={SteadfastTheme.onSurfaceVariant}
                        bg={SteadfastTheme.surfaceVariant}
                        border={SteadfastTheme.outline}
                      />
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.codHero, SteadfastTheme.tabularNums]} selectable>
                        {formatBDT(order.cod_amount)}
                      </Text>
                      <Text style={styles.codTag}>COD</Text>
                    </View>
                  </View>

                  <Text style={styles.customerName} selectable>
                    {order.recipient_name}
                  </Text>

                  <Pressable
                    onPress={() => copyText(order.recipient_phone, 'Phone')}
                    style={styles.infoRow}
                  >
                    <MaterialIcons name="phone-android" size={16} color={SteadfastTheme.primaryDark} />
                    <Text style={[styles.phoneText, SteadfastTheme.tabularNums]} selectable>
                      {order.recipient_phone}
                    </Text>
                    {order.alternative_phone ? (
                      <Text style={[styles.altPhoneText, SteadfastTheme.tabularNums]} selectable>
                        · {order.alternative_phone}
                      </Text>
                    ) : null}
                    <MaterialIcons name="content-copy" size={14} color={SteadfastTheme.muted} />
                  </Pressable>

                  <View style={styles.infoRow}>
                    <MaterialIcons
                      name="location-on"
                      size={16}
                      color={SteadfastTheme.primaryDark}
                      style={{ marginTop: 2 }}
                    />
                    <Text style={styles.addressText} selectable>
                      {order.recipient_address}
                    </Text>
                  </View>

                  {order.note?.trim() ? (
                    <View style={styles.noteBox}>
                      <Text style={styles.addressText} selectable>
                        Note: {order.note}
                      </Text>
                    </View>
                  ) : null}

                  {order.service_alert?.message ? (
                    <View style={styles.alertBox}>
                      <MaterialIcons name="info-outline" size={16} color={SteadfastTheme.warning} />
                      <Text style={styles.alertText}>{order.service_alert.message}</Text>
                    </View>
                  ) : null}

                  {/* SteadFast Split Action Buttons (matching 4.webp) */}
                  <View style={styles.quickActionBar}>
                    <SButton
                      label="Call"
                      icon="call"
                      variant="mint"
                      compact
                      onPress={() => Linking.openURL(`tel:${order.recipient_phone}`).catch(() => {})}
                      style={{ flex: 1 }}
                    />
                    <SButton
                      label="Copy Info"
                      icon="content-copy"
                      variant="mint"
                      compact
                      onPress={copyFullCustomer}
                      style={{ flex: 1 }}
                    />
                    <SButton
                      label={fraudLoading ? 'Checking…' : 'Risk'}
                      icon="verified-user"
                      variant="mintOutline"
                      compact
                      loading={fraudLoading}
                      onPress={handleFraudCheck}
                      style={{ flex: 1 }}
                    />
                  </View>

                  {fraudResult ? (
                    <FraudBadgeCard
                      phone={order.recipient_phone}
                      result={fraudResult}
                      onDismiss={() => setFraudResult(null)}
                    />
                  ) : null}
                </SCard>

                {/* Items Card */}
                {order.products.length > 0 || order.manualProductText ? (
                  <SCard>
                    <Text style={styles.sectionLabel}>ORDER ITEMS</Text>
                    {order.products.map((item, idx) => (
                      <View
                        key={`${item.productId}-${idx}`}
                        style={[
                          styles.itemRow,
                          idx > 0 && styles.itemRowBorder,
                        ]}
                      >
                        <Text style={styles.itemName} numberOfLines={1}>
                          {item.name}{' '}
                          <Text style={styles.itemQty}>×{item.quantity}</Text>
                        </Text>
                        <Text style={[styles.itemPrice, SteadfastTheme.tabularNums]}>
                          {formatBDT(item.price * item.quantity)}
                        </Text>
                      </View>
                    ))}
                    {order.manualProductText ? (
                      <Text style={styles.manualItemText}>{order.manualProductText}</Text>
                    ) : null}
                  </SCard>
                ) : null}

                {isDraft ? (
                  <SCard tonal>
                    <SButton
                      label="Submit Order"
                      icon="check-circle"
                      loading={verifyingDraft}
                      onPress={handleVerifyDraft}
                    />
                  </SCard>
                ) : isPlaced ? (
                  <SCard>
                    <View style={styles.sectionTop}>
                      <Text style={styles.sectionLabel}>STEADFAST COURIER</Text>
                      <Pressable
                        onPress={handleSyncStatus}
                        disabled={syncingStatus}
                        style={styles.refreshMiniBtn}
                        hitSlop={8}
                      >
                        <MaterialIcons
                          name="sync"
                          size={14}
                          color={SteadfastTheme.primaryDark}
                        />
                        <Text style={styles.syncLink}>
                          {syncingStatus ? 'Syncing…' : 'Refresh'}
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
                        <View style={styles.courierValRow}>
                          <Text style={[styles.courierVal, SteadfastTheme.tabularNums]} selectable>
                            #{order.consignment_id ?? '—'}
                          </Text>
                          <MaterialIcons name="content-copy" size={13} color={SteadfastTheme.primaryDark} />
                        </View>
                      </Pressable>
                      <View style={styles.courierDivider} />
                      <Pressable
                        onPress={() => copyText(order.tracking_code || '', 'Tracking Code')}
                        style={styles.courierCell}
                      >
                        <Text style={styles.courierLbl}>Tracking Code</Text>
                        <View style={styles.courierValRow}>
                          <Text style={[styles.courierVal, SteadfastTheme.tabularNums]} selectable>
                            {order.tracking_code || '—'}
                          </Text>
                          <MaterialIcons name="content-copy" size={13} color={SteadfastTheme.primaryDark} />
                        </View>
                      </Pressable>
                    </View>

                    <View style={styles.courierBtnGrid}>
                      <SButton
                        label={loadingTimeline ? 'Loading…' : 'Timeline'}
                        icon="timeline"
                        variant="mint"
                        compact
                        loading={loadingTimeline}
                        onPress={handleLoadTimeline}
                        style={{ flex: 1 }}
                      />

                      {order.tracking_link ? (
                        <SButton
                          label="Track Link"
                          icon="open-in-new"
                          variant="mintOutline"
                          compact
                          onPress={() => Linking.openURL(order.tracking_link!).catch(() => {})}
                          style={{ flex: 1 }}
                        />
                      ) : null}
                    </View>

                    {isAdmin && order.delivery_status !== 'delivered' ? (
                      <SButton
                        label="Request Parcel Return"
                        icon="assignment-return"
                        variant="dangerSoft"
                        compact
                        onPress={() => setReturnModalOpen(true)}
                        style={{ marginTop: 8 }}
                      />
                    ) : null}

                    {timeline ? (
                      <View style={styles.timelineWrap}>
                        {timeline.length === 0 ? (
                          <Text style={styles.timelineEmpty}>No tracking events yet.</Text>
                        ) : (
                          timeline.map((ev, idx) => (
                            <View key={idx} style={styles.timelineItem}>
                              <View style={styles.timelineRailWrap}>
                                <View
                                  style={[
                                    styles.timelineDot,
                                    idx === 0 && styles.timelineDotFirst,
                                  ]}
                                />
                                {idx < timeline.length - 1 ? (
                                  <View style={styles.timelineLine} />
                                ) : null}
                              </View>
                              <View style={{ flex: 1, paddingBottom: 12 }}>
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
                  </SCard>
                ) : isAdmin ? (
                  <SCard tonal>
                    <SButton
                      label="Send Order to SteadFast"
                      icon="local-shipping"
                      loading={placing}
                      onPress={handlePlaceToSteadFast}
                    />
                    <Text style={styles.placeHint}>
                      Books parcel on SteadFast & locks staff editing automatically.
                    </Text>
                  </SCard>
                ) : null}

                <Text style={styles.footerMeta}>
                  Added by {addedByLabel}
                  {addedAgo ? ` · ${addedAgo}` : ''}
                  {!isDraft && isPlaced && !isAdmin
                    ? ' · Submitted (read-only)'
                    : !isDraft && !isAdmin && !isOwner
                    ? ` · Only ${order.createdByName || 'creator'} or Admin can edit`
                    : ''}
                </Text>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>

      <SModalSheet
        visible={returnModalOpen}
        title="Request Parcel Return"
        subtitle={`CN#${order.consignment_id} · ${order.invoice}`}
        onClose={() => setReturnModalOpen(false)}
      >
        <STextField
          label="Reason (optional)"
          placeholder="e.g., Customer changed their mind"
          value={returnReason}
          onChangeText={setReturnReason}
          multiline
          style={{ minHeight: 80 }}
        />
        <SButton
          label="Submit Return Request"
          variant="danger"
          icon="assignment-return"
          loading={submittingReturn}
          onPress={handleRequestReturn}
        />
      </SModalSheet>

      <SConfirmModal
        visible={confirmDeleteOpen}
        title="Delete Order"
        message={`Delete order for ${order.recipient_name}? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={executeDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <SConfirmModal
        visible={confirmPlaceOpen}
        title="Send to SteadFast"
        message={`Send ${order.recipient_name} (${formatBDT(order.cod_amount)}) to SteadFast Courier? Once submitted, it cannot be deleted.`}
        confirmLabel="Send Now"
        loading={placing}
        onConfirm={executePlaceToSteadFast}
        onCancel={() => setConfirmPlaceOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SteadfastTheme.primary,
  },
  curvedSheet: {
    flex: 1,
    backgroundColor: SteadfastTheme.canvas,
    borderTopLeftRadius: SteadfastTheme.radius.xl,
    borderTopRightRadius: SteadfastTheme.radius.xl,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  notFound: {
    fontSize: 16,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnDanger: {
    backgroundColor: 'rgba(220, 38, 38, 0.35)',
  },
  headerCancelPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  headerCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  headerLockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  headerLockText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scroll: {
    padding: SteadfastTheme.space.lg,
    paddingBottom: 42,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    marginBottom: 12,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  codHero: {
    fontSize: 23,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
    letterSpacing: -0.5,
  },
  codTag: {
    fontSize: 10.5,
    fontWeight: '700',
    color: SteadfastTheme.muted,
    letterSpacing: 0.5,
  },
  customerName: {
    fontSize: 19,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
    letterSpacing: -0.2,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 7,
  },
  phoneText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  altPhoneText: {
    fontSize: 14,
    color: SteadfastTheme.onSurfaceVariant,
  },
  addressText: {
    flex: 1,
    fontSize: 14,
    color: SteadfastTheme.onSurfaceVariant,
    lineHeight: 20,
  },
  noteBox: {
    marginTop: 6,
    backgroundColor: SteadfastTheme.noteBg,
    borderRadius: SteadfastTheme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noteTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: SteadfastTheme.noteLabel,
    letterSpacing: 0.5,
  },
  noteBody: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurface,
    marginTop: 2,
    lineHeight: 19,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    backgroundColor: SteadfastTheme.warningContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.warningBorder,
    borderRadius: SteadfastTheme.radius.sm,
    padding: 10,
  },
  alertText: {
    flex: 1,
    fontSize: 12.5,
    color: SteadfastTheme.onWarningContainer,
    fontWeight: '600',
  },
  quickActionBar: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: SteadfastTheme.muted,
    letterSpacing: 0.7,
    marginBottom: 10,
  },
  sectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  refreshMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SteadfastTheme.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: SteadfastTheme.radius.pill,
  },
  syncLink: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 12,
  },
  itemRowBorder: {
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  itemName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  itemQty: {
    color: SteadfastTheme.primaryDark,
    fontWeight: '700',
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  manualItemText: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  courierBox: {
    flexDirection: 'row',
    backgroundColor: SteadfastTheme.primaryContainerSoft,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    padding: 12,
    marginBottom: 10,
  },
  courierCell: {
    flex: 1,
  },
  courierDivider: {
    width: 1,
    backgroundColor: SteadfastTheme.primaryBorder,
    marginHorizontal: 12,
  },
  courierLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  courierValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  courierVal: {
    fontSize: 14.5,
    fontWeight: '800',
    color: SteadfastTheme.primaryDeep,
  },
  courierBtnGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  timelineWrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  timelineEmpty: {
    fontSize: 13,
    color: SteadfastTheme.muted,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 10,
  },
  timelineRailWrap: {
    alignItems: 'center',
    width: 14,
  },
  timelineDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: SteadfastTheme.primaryBorder,
    marginTop: 4,
  },
  timelineDotFirst: {
    backgroundColor: SteadfastTheme.primary,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: SteadfastTheme.divider,
    marginTop: 3,
  },
  timelineText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: SteadfastTheme.onSurface,
    lineHeight: 19,
  },
  timelineTime: {
    fontSize: 11.5,
    color: SteadfastTheme.muted,
    marginTop: 2,
  },
  placeHint: {
    fontSize: 12,
    color: SteadfastTheme.onPrimaryContainer,
    textAlign: 'center',
    marginTop: 8,
    fontWeight: '500',
  },
  footerMeta: {
    fontSize: 12,
    color: SteadfastTheme.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  switchLbl: {
    fontSize: 14.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
});
