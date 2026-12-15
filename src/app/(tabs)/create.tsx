import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ProductPicker } from '@/components/product-picker';
import {
  FraudBadgeCard,
  SButton,
  SCard,
  SHeader,
  SModalSheet,
  SSegmentedControl,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import {
  formatBDT,
  formatRelativeTime,
  SteadfastTheme,
} from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  FraudCheckResult,
  Order,
  OrderInputMode,
  OrderProductItem,
} from '@/types/models';
import {
  DEFAULT_REQUIRED_ORDER_FIELDS,
  generateInvoiceId,
  normalizePastedText,
  parseLineByLineOrders,
  REQUIRED_FIELD_META,
  toEnglishDigits,
  validateOrderFields,
} from '@/utils/order-parser';

interface ValidationIssue {
  index: number;
  label: string;
  reasons: string[];
}

export default function CreateOrderScreen() {
  const {
    isTestMode,
    settings,
    products,
    drafts,
    createDraftsLocal,
    updateDraftLocal,
    deleteDraftLocal,
    verifyDraftToOrder,
    verifyAllDrafts,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<OrderInputMode>(settings.defaultOrderInputMode);

  // Quick Paste state
  const [rawText, setRawText] = useState('');
  const [showPasteProducts, setShowPasteProducts] = useState(false);
  const [pasteProducts, setPasteProducts] = useState<OrderProductItem[]>([]);
  const [pasteManualText, setPasteManualText] = useState('');
  const [pasteErrors, setPasteErrors] = useState<ValidationIssue[]>([]);

  // Manual Form state
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [codAmount, setCodAmount] = useState('');
  const [invoice, setInvoice] = useState(() =>
    generateInvoiceId(settings.invoicePrefix || 'ORD')
  );
  const [note, setNote] = useState('');
  const [formProducts, setFormProducts] = useState<OrderProductItem[]>([]);
  const [formManualText, setFormManualText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Added order list interactions (risk check, edit modal, submit)
  const [checkingRiskId, setCheckingRiskId] = useState<string | null>(null);
  const [riskById, setRiskById] = useState<Record<string, FraudCheckResult>>({});
  const [submittingAll, setSubmittingAll] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Inline Edit modal state for an added order
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCod, setEditCod] = useState('');
  const [editWeight, setEditWeight] = useState('');
  const [editProducts, setEditProducts] = useState<OrderProductItem[]>([]);
  const [editManualText, setEditManualText] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Submit All summary bottom modal state (all order product names, copyable)
  const [submittedSummaryOrders, setSubmittedSummaryOrders] = useState<Order[] | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const requiredFields = useMemo(
    () =>
      settings.requiredOrderFields && settings.requiredOrderFields.length > 0
        ? settings.requiredOrderFields
        : DEFAULT_REQUIRED_ORDER_FIELDS,
    [settings.requiredOrderFields]
  );

  const requiredLabelsText = useMemo(
    () =>
      REQUIRED_FIELD_META.filter((f) => requiredFields.includes(f.key))
        .map((f) => f.label)
        .join(', '),
    [requiredFields]
  );

  useEffect(() => {
    setMode(settings.defaultOrderInputMode);
  }, [settings.defaultOrderInputMode]);

  useEffect(() => {
    if (!settings.autoCalculateCodFromProducts || formProducts.length === 0) return;
    const sum =
      formProducts.reduce((acc, p) => acc + p.price * p.quantity, 0) +
      Number(settings.defaultDeliveryCharge || 0);
    setCodAmount(String(sum));
  }, [formProducts, settings.autoCalculateCodFromProducts, settings.defaultDeliveryCharge]);

  const parsedOrders = useMemo(
    () => parseLineByLineOrders(rawText, settings.lineByLineOrder, products, requiredFields),
    [rawText, settings.lineByLineOrder, products, requiredFields]
  );

  const handleRawTextChange = (text: string) => {
    setRawText(text);
    if (pasteErrors.length > 0) setPasteErrors([]);
  };

  const handlePasteClipboard = async () => {
    try {
      const clipboard = await Clipboard.getStringAsync();
      const cleaned = normalizePastedText(clipboard || '');
      if (!cleaned) {
        showToast('Clipboard is empty', 'info');
        return;
      }
      setRawText((prev) => {
        const existingClean = normalizePastedText(prev);
        return existingClean ? `${existingClean}\n---\n${cleaned}` : cleaned;
      });
      setPasteErrors([]);
      triggerHaptic('light');
    } catch {
      showToast('Could not read clipboard', 'error');
    }
  };

  const handleAddPasted = async () => {
    if (parsedOrders.length === 0) {
      setPasteErrors([
        {
          index: 1,
          label: 'No order text',
          reasons: ['Paste customer details first.'],
        },
      ]);
      triggerHaptic('error');
      return;
    }

    const issues: ValidationIssue[] = [];
    const preparedPayload = parsedOrders.map((draft, idx) => {
      const combinedProducts =
        parsedOrders.length === 1 && pasteProducts.length > 0
          ? pasteProducts
          : draft.matchedProducts;

      const combinedManual = [
        draft.manualProductText,
        parsedOrders.length === 1 ? pasteManualText.trim() : '',
      ]
        .filter(Boolean)
        .join(', ');

      let finalCod = draft.cod_amount;
      if (
        finalCod === 0 &&
        combinedProducts.length > 0 &&
        settings.autoCalculateCodFromProducts
      ) {
        finalCod =
          combinedProducts.reduce((s, p) => s + p.price * p.quantity, 0) +
          Number(settings.defaultDeliveryCharge || 0);
      }

      const check = validateOrderFields(
        {
          recipient_name: draft.recipient_name,
          recipient_phone: draft.recipient_phone,
          recipient_address: draft.recipient_address,
          cod_amount: finalCod,
          hasExplicitCod: draft.hasExplicitCod || finalCod > 0,
          productsCount: combinedProducts.length,
          manualProductText: combinedManual,
          note: draft.note,
        },
        requiredFields
      );

      if (!isTestMode && !check.isValid) {
        const reasons: string[] = [];
        if (check.missingFields.length > 0) {
          reasons.push(`Missing: ${check.missingFields.join(', ')}`);
        }
        if (check.warnings.length > 0) {
          reasons.push(...check.warnings);
        }
        issues.push({
          index: idx + 1,
          label: draft.recipient_name || `Order #${idx + 1}`,
          reasons,
        });
      }

      return {
        invoice: draft.invoice,
        recipient_name: draft.recipient_name || (isTestMode ? `Test Customer #${idx + 1}` : ''),
        recipient_phone: draft.recipient_phone || (isTestMode ? '01700000000' : ''),
        recipient_address: draft.recipient_address || (isTestMode ? 'Test Address' : ''),
        cod_amount: finalCod,
        products: combinedProducts,
        manualProductText: combinedManual,
        note: draft.note,
        rawInput: draft.rawBlock,
        source: 'message' as const,
      };
    });

    if (!isTestMode && issues.length > 0) {
      setPasteErrors(issues);
      triggerHaptic('error');
      showToast(
        issues.length === 1
          ? 'Missing required fields'
          : `${issues.length} orders are incomplete`,
        'error'
      );
      return;
    }

    setAdding(true);
    try {
      const created = await createDraftsLocal(preparedPayload);
      triggerHaptic('success');
      showToast(
        created.length === 1 ? '1 order added' : `${created.length} orders added`,
        'success'
      );
      setRawText('');
      setPasteProducts([]);
      setPasteManualText('');
      setShowPasteProducts(false);
      setPasteErrors([]);
    } catch (err: any) {
      showToast(err?.message || 'Could not add order', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleAddForm = async () => {
    setFormError(null);
    const cleanPhone = toEnglishDigits(recipientPhone).replace(/\D/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('880') && cleanPhone.length === 13
        ? cleanPhone.slice(2)
        : cleanPhone;

    const rawCodTrimmed = toEnglishDigits(codAmount).trim();
    const parsedCod = rawCodTrimmed ? Number(rawCodTrimmed) : 0;

    const check = validateOrderFields(
      {
        recipient_name: recipientName,
        recipient_phone: normalizedPhone,
        recipient_address: recipientAddress,
        cod_amount: parsedCod,
        hasExplicitCod: rawCodTrimmed.length > 0,
        productsCount: formProducts.length,
        manualProductText: formManualText,
        note,
      },
      requiredFields
    );

    if (!isTestMode && !check.isValid) {
      const parts: string[] = [];
      if (check.missingFields.length > 0) {
        parts.push(`Missing: ${check.missingFields.join(', ')}`);
      }
      if (check.warnings.length > 0) {
        parts.push(...check.warnings);
      }
      const msg = parts.join(' · ');
      setFormError(msg);
      showToast(msg, 'error');
      triggerHaptic('error');
      return;
    }

    setAdding(true);
    try {
      await createDraftsLocal([
        {
          invoice: invoice.trim() || undefined,
          recipient_name: recipientName.trim() || (isTestMode ? 'Test Customer' : ''),
          recipient_phone: normalizedPhone || (isTestMode ? '01700000000' : ''),
          recipient_address: recipientAddress.trim() || (isTestMode ? 'Test Address' : ''),
          cod_amount: Number.isFinite(parsedCod) ? parsedCod : 0,
          products: formProducts,
          manualProductText: formManualText.trim(),
          note: note.trim(),
          source: 'call',
        },
      ]);
      triggerHaptic('success');
      showToast('Order added', 'success');
      setRecipientName('');
      setRecipientPhone('');
      setRecipientAddress('');
      setCodAmount('');
      setNote('');
      setFormProducts([]);
      setFormManualText('');
      setFormError(null);
      setInvoice(generateInvoiceId(settings.invoicePrefix || 'ORD'));
    } catch (err: any) {
      showToast(err?.message || 'Could not add order', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleCall = (phone: string) => {
    triggerHaptic('light');
    Linking.openURL(`tel:${phone}`).catch(() => {});
  };

  const handleRiskCheck = async (order: Order) => {
    const cleaned = toEnglishDigits(order.recipient_phone).replace(/\D/g, '');
    const normalized =
      cleaned.startsWith('880') && cleaned.length === 13 ? cleaned.slice(2) : cleaned;
    if (!isTestMode && !/^01\d{9}$/.test(normalized)) {
      showToast('Invalid 11-digit phone number', 'error');
      return;
    }
    setCheckingRiskId(order._id);
    try {
      const data = await api.steadfastFraudCheck(normalized || order.recipient_phone || '01700000000');
      setRiskById((prev) => ({ ...prev, [order._id]: data }));
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Risk check failed', 'error');
    } finally {
      setCheckingRiskId(null);
    }
  };

  const openEditModal = (order: Order) => {
    triggerHaptic('light');
    setEditingOrder(order);
    setEditName(order.recipient_name);
    setEditPhone(order.recipient_phone);
    setEditAddress(order.recipient_address);
    setEditCod(String(order.cod_amount));
    setEditWeight(String(order.weight ?? settings.defaultOrderWeight ?? 0.5));
    setEditProducts(order.products || []);
    setEditManualText(order.manualProductText || '');
    setEditNote(order.note || '');
  };

  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    const cleanPhone = toEnglishDigits(editPhone).replace(/\D/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('880') && cleanPhone.length === 13
        ? cleanPhone.slice(2)
        : cleanPhone;

    const rawCodTrimmed = toEnglishDigits(editCod).trim();
    const parsedCod = rawCodTrimmed ? Number(rawCodTrimmed) : 0;

    const rawWeight = toEnglishDigits(editWeight).replace(',', '.').trim();
    const parsedWeight = rawWeight
      ? Number(rawWeight)
      : Number(settings.defaultOrderWeight ?? 0.5);
    if (Number.isNaN(parsedWeight) || parsedWeight <= 0 || parsedWeight > 1000) {
      showToast('Weight must be between 0.01 and 1000 kg', 'error');
      return;
    }

    const check = validateOrderFields(
      {
        recipient_name: editName,
        recipient_phone: normalizedPhone,
        recipient_address: editAddress,
        cod_amount: parsedCod,
        hasExplicitCod: rawCodTrimmed.length > 0,
        productsCount: editProducts.length,
        manualProductText: editManualText,
        note: editNote,
      },
      requiredFields
    );

    if (!isTestMode && !check.isValid) {
      const msg = [
        check.missingFields.length > 0 ? `Missing: ${check.missingFields.join(', ')}` : '',
        ...check.warnings,
      ]
        .filter(Boolean)
        .join(' · ');
      showToast(msg, 'error');
      return;
    }

    setSavingEdit(true);
    try {
      await updateDraftLocal({
        id: editingOrder._id,
        recipient_name: editName.trim() || (isTestMode ? 'Test Customer' : ''),
        recipient_phone: normalizedPhone || editPhone.trim(),
        recipient_address: editAddress.trim() || (isTestMode ? 'Test Address' : ''),
        cod_amount: Number.isFinite(parsedCod) ? parsedCod : 0,
        weight: Math.round(parsedWeight * 1000) / 1000,
        products: editProducts,
        manualProductText: editManualText.trim(),
        note: editNote.trim(),
      });
      triggerHaptic('success');
      setEditingOrder(null);
      showToast('Order updated', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update order', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAdded = (order: Order) => {
    const run = async () => {
      await deleteDraftLocal(order._id);
      triggerHaptic('medium');
      showToast('Order removed', 'info');
    };

    if (process.env.EXPO_OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Remove ${order.recipient_name}?`)) {
        run();
      }
      return;
    }

    Alert.alert('Remove Order', `Remove ${order.recipient_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: run },
    ]);
  };

  const handleSubmitSingle = async (order: Order) => {
    setBusyItemId(order._id);
    try {
      await verifyDraftToOrder(order._id);
      triggerHaptic('success');
      showToast('Order submitted', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not submit order', 'error');
    } finally {
      setBusyItemId(null);
    }
  };

  const extractOrderProductNames = (order: Order): string[] => {
    const names: string[] = [];
    for (const p of order.products || []) {
      const cleanName = p.name.trim();
      if (cleanName) {
        names.push(p.quantity > 1 ? `${cleanName} ×${p.quantity}` : cleanName);
      }
    }
    const manual = order.manualProductText?.trim();
    if (manual) {
      names.push(manual);
    }
    return names;
  };

  const handleCopyProductValue = async (text: string, key: string, toastLabel: string) => {
    if (!text.trim()) return;
    await Clipboard.setStringAsync(text).catch(() => {});
    triggerHaptic('light');
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
    showToast(`${toastLabel} copied`, 'success');
  };

  const formatOrderCopyText = (
    consignmentId: number | null | undefined,
    productText: string
  ): string => {
    const cid = consignmentId ? String(consignmentId) : '';
    const prod = productText.trim();
    if (cid && prod) return `${cid} - ${prod}`;
    return cid || prod;
  };

  const handleCopyAllSubmittedProducts = async () => {
    if (!submittedSummaryOrders || submittedSummaryOrders.length === 0) return;
    const allLines: string[] = [];
    for (const order of submittedSummaryOrders) {
      const names = extractOrderProductNames(order);
      const line = formatOrderCopyText(order.consignment_id, names.join(', '));
      if (line) {
        allLines.push(line);
      }
    }
    if (allLines.length === 0) {
      showToast('No product names to copy', 'info');
      return;
    }
    await handleCopyProductValue(allLines.join('\n'), '__all__', 'All items');
  };

  const handleSubmitAll = async () => {
    if (drafts.length === 0 || submittingAll) return;
    setSubmittingAll(true);
    try {
      const submitted = await verifyAllDrafts();
      triggerHaptic('success');
      showToast(
        submitted.length === 1
          ? '1 order submitted'
          : `${submitted.length} orders submitted`,
        'success'
      );
      setCopiedKey(null);
      setSubmittedSummaryOrders(submitted);
    } catch (err: any) {
      showToast(err?.message || 'Could not submit orders', 'error');
    } finally {
      setSubmittingAll(false);
    }
  };

  const attachedCount = pasteProducts.reduce((s, p) => s + p.quantity, 0);
  const detectedCount = parsedOrders.length;

  return (
    <View style={styles.root}>
      <SHeader
        title="New Order"
        subtitle={mode === 'textarea' ? 'Paste and add orders' : 'Fill order details'}
        rightSlot={
          mode === 'textarea' ? (
            <Pressable
              onPress={handlePasteClipboard}
              style={({ pressed }) => [
                styles.headerActionPill,
                pressed && { opacity: 0.8 },
              ]}
            >
              <MaterialIcons name="content-paste" size={15} color={SteadfastTheme.primaryDark} />
              <Text style={styles.headerActionText}>Paste</Text>
            </Pressable>
          ) : null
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
            {/* Mode Switcher */}
            <SSegmentedControl<OrderInputMode>
              value={mode}
              onChange={(next) => {
                setMode(next);
                setPasteErrors([]);
                setFormError(null);
              }}
              options={[
                { key: 'textarea', label: 'Quick Paste', icon: 'content-paste' },
                { key: 'form', label: 'Manual Form', icon: 'edit-note' },
              ]}
              style={{ marginBottom: 12 }}
            />

            {mode === 'textarea' ? (
              <View>
                <SCard style={{ padding: 12 }}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardSectionTitle}>Order Text</Text>
                    <Pressable
                      onPress={() => router.push('/(tabs)/settings')}
                      hitSlop={6}
                      style={styles.reqLinkBtn}
                    >
                      <MaterialIcons name="tune" size={13} color={SteadfastTheme.primaryDark} />
                      <Text style={styles.reqLinkText}>Required fields</Text>
                    </Pressable>
                  </View>

                  <TextInput
                    value={rawText}
                    onChangeText={handleRawTextChange}
                    multiline
                    placeholder={`Nusrat Jahan\n01712345678\nHouse 14, Road 3, Mirpur, Dhaka\n1250`}
                    placeholderTextColor={SteadfastTheme.muted}
                    style={styles.textarea}
                    textAlignVertical="top"
                  />

                  <View style={styles.helperStrip}>
                    <Pressable
                      onPress={handlePasteClipboard}
                      style={({ pressed }) => [
                        styles.mintChipBtn,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <MaterialIcons
                        name="content-paste"
                        size={15}
                        color={SteadfastTheme.primaryDark}
                      />
                      <Text style={styles.mintChipText}>Paste</Text>
                    </Pressable>

                    {detectedCount <= 1 ? (
                      <Pressable
                        onPress={() => {
                          triggerHaptic('selection');
                          setShowPasteProducts((v) => !v);
                        }}
                        style={({ pressed }) => [
                          styles.neutralChipBtn,
                          showPasteProducts && styles.neutralChipBtnActive,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <MaterialIcons
                          name={showPasteProducts ? 'expand-less' : 'add-shopping-cart'}
                          size={15}
                          color={
                            showPasteProducts
                              ? SteadfastTheme.primaryDark
                              : SteadfastTheme.onSurfaceVariant
                          }
                        />
                        <Text
                          style={[
                            styles.neutralChipText,
                            showPasteProducts && { color: SteadfastTheme.primaryDark },
                          ]}
                        >
                          {attachedCount > 0 || pasteManualText.trim()
                            ? `Items (${attachedCount || 1})`
                            : 'Products'}
                        </Text>
                      </Pressable>
                    ) : null}

                    <View style={{ flex: 1 }} />

                    {rawText ? (
                      <Pressable
                        onPress={() => {
                          triggerHaptic('light');
                          setRawText('');
                          setPasteErrors([]);
                        }}
                        hitSlop={8}
                      >
                        <Text style={styles.clearText}>Clear</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {showPasteProducts && detectedCount <= 1 ? (
                    <View style={styles.expandBox}>
                      <ProductPicker
                        catalog={products}
                        mode={settings.productInputMode}
                        selectedProducts={pasteProducts}
                        onChangeProducts={setPasteProducts}
                        manualText={pasteManualText}
                        onChangeManualText={setPasteManualText}
                      />
                    </View>
                  ) : null}

                  <Text style={styles.requiredHint}>
                    Required: {requiredLabelsText}
                  </Text>
                </SCard>

                {/* Incomplete Data Error Box */}
                {pasteErrors.length > 0 ? (
                  <View style={styles.errorCard}>
                    <View style={styles.errorCardHeader}>
                      <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
                      <Text style={styles.errorCardTitle}>
                        Incomplete order — please fix before adding
                      </Text>
                    </View>
                    {pasteErrors.map((issue) => (
                      <View key={issue.index} style={styles.errorItemRow}>
                        <Text style={styles.errorItemLabel}>
                          #{issue.index} ({issue.label}):
                        </Text>
                        <Text style={styles.errorItemReason}>
                          {issue.reasons.join(' · ')}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Simple Add Button */}
                {detectedCount > 0 ? (
                  <View style={styles.addBtnWrap}>
                    <SButton
                      label="Add"
                      icon="add"
                      loading={adding}
                      onPress={handleAddPasted}
                    />
                  </View>
                ) : null}
              </View>
            ) : (
              /* MODE 2: MANUAL FORM */
              <View style={{ gap: 12 }}>
                {formError ? (
                  <View style={styles.errorCard}>
                    <View style={styles.errorCardHeader}>
                      <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
                      <Text style={styles.errorCardTitle}>Incomplete order</Text>
                    </View>
                    <Text style={styles.errorItemReason}>{formError}</Text>
                  </View>
                ) : null}

                <SCard>
                  <Text style={styles.cardSectionTitle}>Customer Details</Text>
                  <STextField
                    label="Customer Name"
                    placeholder="e.g., Nusrat Jahan"
                    leftIcon="person-outline"
                    value={recipientName}
                    onChangeText={(v) => {
                      setRecipientName(v);
                      if (formError) setFormError(null);
                    }}
                  />

                  <STextField
                    label="Phone Number (11 digits)"
                    placeholder="01712345678"
                    leftIcon="phone-android"
                    value={recipientPhone}
                    onChangeText={(v) => {
                      setRecipientPhone(v);
                      if (formError) setFormError(null);
                    }}
                    keyboardType="phone-pad"
                  />

                  <STextField
                    label="Delivery Address"
                    placeholder="House, road, area, city"
                    leftIcon="location-on"
                    value={recipientAddress}
                    onChangeText={(v) => {
                      setRecipientAddress(v);
                      if (formError) setFormError(null);
                    }}
                    multiline
                    style={{ minHeight: 64 }}
                    containerStyle={{ marginBottom: 0 }}
                  />
                </SCard>

                <SCard>
                  <Text style={styles.cardSectionTitle}>Items, COD &amp; Note</Text>

                  <ProductPicker
                    catalog={products}
                    mode={settings.productInputMode}
                    selectedProducts={formProducts}
                    onChangeProducts={setFormProducts}
                    manualText={formManualText}
                    onChangeManualText={setFormManualText}
                  />

                  <STextField
                    label="COD Amount (৳)"
                    placeholder="1250"
                    value={codAmount}
                    onChangeText={(v) => {
                      setCodAmount(v);
                      if (formError) setFormError(null);
                    }}
                    keyboardType="numeric"
                  />

                  <STextField
                    label="Delivery Note"
                    placeholder="Optional note"
                    leftIcon="sticky-note-2"
                    value={note}
                    onChangeText={(v) => {
                      setNote(v);
                      if (formError) setFormError(null);
                    }}
                    containerStyle={{ marginBottom: 0 }}
                  />
                </SCard>

                <SButton
                  label="Add"
                  icon="add"
                  loading={adding}
                  onPress={handleAddForm}
                />
              </View>
            )}

            {/* Added Orders List right below the Add button: Call, Risk Check, Edit, Delete, Submit All */}
            {drafts.length > 0 ? (
              <View style={styles.addedSection}>
                <View style={styles.addedHeader}>
                  <Text style={styles.addedHeading}>
                    Orders ({drafts.length})
                  </Text>
                  <SButton
                    label={`Submit All (${drafts.length})`}
                    icon="check-circle"
                    compact
                    loading={submittingAll}
                    onPress={handleSubmitAll}
                  />
                </View>

                {drafts.map((item) => {
                  const isRiskLoading = checkingRiskId === item._id;
                  const isBusy = busyItemId === item._id;
                  const riskData = riskById[item._id];
                  const itemSummary = [
                    ...item.products.map((p) =>
                      p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name
                    ),
                    item.manualProductText?.trim(),
                  ]
                    .filter(Boolean)
                    .join(', ');

                  return (
                    <SCard key={item._id} style={styles.addedCard}>
                      <View style={styles.addedTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.addedName} numberOfLines={1}>
                            {item.recipient_name}
                          </Text>
                          <Text style={styles.addedMeta} numberOfLines={1}>
                            {item.recipient_phone} · {formatRelativeTime(item.createdAt)}
                          </Text>
                        </View>
                        <Text style={[styles.addedCod, SteadfastTheme.tabularNums]}>
                          {formatBDT(item.cod_amount)}
                        </Text>
                      </View>

                      <Text style={styles.addedAddr} numberOfLines={2}>
                        {item.recipient_address}
                      </Text>

                      {itemSummary ? (
                        <Text style={styles.addedItems} numberOfLines={1}>
                          {itemSummary}
                        </Text>
                      ) : null}

                      {item.note?.trim() ? (
                        <Text style={styles.addedNote} numberOfLines={1}>
                          Note: {item.note}
                        </Text>
                      ) : null}

                      {riskData ? (
                        <View style={{ marginTop: 8 }}>
                          <FraudBadgeCard
                            phone={item.recipient_phone}
                            result={riskData}
                            onDismiss={() =>
                              setRiskById((prev) => {
                                const next = { ...prev };
                                delete next[item._id];
                                return next;
                              })
                            }
                          />
                        </View>
                      ) : null}

                      <View style={styles.addedActions}>
                        <Pressable
                          onPress={() => handleCall(item.recipient_phone)}
                          style={({ pressed }) => [
                            styles.actionMintBtn,
                            pressed && { opacity: 0.75 },
                          ]}
                        >
                          <MaterialIcons name="call" size={14} color={SteadfastTheme.primaryDark} />
                          <Text style={styles.actionMintText}>Call</Text>
                        </Pressable>

                        <Pressable
                          disabled={isRiskLoading}
                          onPress={() => handleRiskCheck(item)}
                          style={({ pressed }) => [
                            styles.actionMintBtn,
                            pressed && { opacity: 0.75 },
                            isRiskLoading && { opacity: 0.6 },
                          ]}
                        >
                          <MaterialIcons
                            name="verified-user"
                            size={14}
                            color={SteadfastTheme.primaryDark}
                          />
                          <Text style={styles.actionMintText}>
                            {isRiskLoading ? '…' : 'Risk'}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => openEditModal(item)}
                          style={({ pressed }) => [
                            styles.actionNeutralBtn,
                            pressed && { opacity: 0.75 },
                          ]}
                        >
                          <MaterialIcons
                            name="edit"
                            size={14}
                            color={SteadfastTheme.onSurfaceVariant}
                          />
                          <Text style={styles.actionNeutralText}>Edit</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => handleDeleteAdded(item)}
                          style={({ pressed }) => [
                            styles.actionDangerBtn,
                            pressed && { opacity: 0.75 },
                          ]}
                          hitSlop={4}
                        >
                          <MaterialIcons
                            name="delete-outline"
                            size={16}
                            color={SteadfastTheme.error}
                          />
                        </Pressable>

                        <Pressable
                          disabled={isBusy}
                          onPress={() => handleSubmitSingle(item)}
                          style={({ pressed }) => [
                            styles.actionSubmitBtn,
                            pressed && { opacity: 0.8 },
                            isBusy && { opacity: 0.6 },
                          ]}
                        >
                          <MaterialIcons name="check" size={15} color="#FFFFFF" />
                        </Pressable>
                      </View>
                    </SCard>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>

      {/* Edit Added Order Sheet */}
      <SModalSheet
        visible={Boolean(editingOrder)}
        title="Edit Order"
        onClose={() => setEditingOrder(null)}
      >
        <STextField
          label="Customer Name"
          value={editName}
          onChangeText={setEditName}
        />
        <STextField
          label="Phone Number"
          value={editPhone}
          onChangeText={setEditPhone}
          keyboardType="phone-pad"
        />
        <STextField
          label="Delivery Address"
          value={editAddress}
          onChangeText={setEditAddress}
          multiline
          style={{ minHeight: 62 }}
        />
        <View style={styles.editTwoCol}>
          <STextField
            label="COD Amount (৳)"
            value={editCod}
            onChangeText={setEditCod}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
          <STextField
            label="Weight (kg)"
            placeholder="0.5"
            value={editWeight}
            onChangeText={setEditWeight}
            keyboardType="decimal-pad"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <ProductPicker
          catalog={products}
          mode={settings.productInputMode}
          selectedProducts={editProducts}
          onChangeProducts={setEditProducts}
          manualText={editManualText}
          onChangeManualText={setEditManualText}
        />
        <STextField
          label="Note"
          placeholder="Optional note"
          value={editNote}
          onChangeText={setEditNote}
        />
        <SButton
          label="Save Changes"
          icon="check-circle"
          loading={savingEdit}
          onPress={handleSaveEdit}
          style={{ marginTop: 6 }}
        />
      </SModalSheet>

      {/* Submit All Bottom Sheet: All Submitted Order Product Names (All Copyable) */}
      <SModalSheet
        visible={Boolean(submittedSummaryOrders)}
        title="Submitted Order Products"
        subtitle={
          submittedSummaryOrders
            ? `${submittedSummaryOrders.length} ${
                submittedSummaryOrders.length === 1 ? 'order' : 'orders'
              } submitted · Default weight ${settings.defaultOrderWeight ?? 0.5} kg · Tap any item to copy`
            : undefined
        }
        onClose={() => setSubmittedSummaryOrders(null)}
      >
        <View style={styles.summaryTopBar}>
          <Text style={styles.summaryCountText}>
            {submittedSummaryOrders
              ? `${submittedSummaryOrders.reduce(
                  (sum, o) => sum + extractOrderProductNames(o).length,
                  0
                )} product item(s)`
              : ''}
          </Text>
          <Pressable
            onPress={handleCopyAllSubmittedProducts}
            style={({ pressed }) => [
              styles.summaryCopyAllPill,
              copiedKey === '__all__' && styles.summaryCopyPillDone,
              pressed && { opacity: 0.78 },
            ]}
          >
            <MaterialIcons
              name={copiedKey === '__all__' ? 'check' : 'content-copy'}
              size={14}
              color={copiedKey === '__all__' ? '#FFFFFF' : SteadfastTheme.primaryDark}
            />
            <Text
              style={[
                styles.summaryCopyAllText,
                copiedKey === '__all__' && { color: '#FFFFFF' },
              ]}
            >
              {copiedKey === '__all__' ? 'Copied All' : 'Copy All'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.summaryList}>
          {(submittedSummaryOrders || []).map((order, orderIdx) => {
            const productNames = extractOrderProductNames(order);
            const fullLine = formatOrderCopyText(order.consignment_id, productNames.join(', '));
            const orderKey = `order-${order._id}`;
            const orderCopied = copiedKey === orderKey;

            return (
              <View key={order._id} style={styles.summaryOrderCard}>
                <View style={styles.summaryOrderHead}>
                  <View style={styles.summaryOrderNum}>
                    <Text style={styles.summaryOrderNumText}>{orderIdx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.summaryCustomerName} numberOfLines={1}>
                      {order.recipient_name}
                    </Text>
                    <Text style={styles.summaryOrderMeta} numberOfLines={1}>
                      {order.consignment_id ? `CN#${order.consignment_id} · ` : ''}
                      {order.invoice} · {order.weight ?? settings.defaultOrderWeight ?? 0.5} kg ·{' '}
                      {formatBDT(order.cod_amount)}
                    </Text>
                  </View>
                  {productNames.length > 1 ? (
                    <Pressable
                      onPress={() =>
                        handleCopyProductValue(fullLine, orderKey, `${order.recipient_name}'s products`)
                      }
                      style={({ pressed }) => [
                        styles.summaryMiniCopyBtn,
                        orderCopied && styles.summaryCopyPillDone,
                        pressed && { opacity: 0.75 },
                      ]}
                      hitSlop={6}
                    >
                      <MaterialIcons
                        name={orderCopied ? 'check' : 'content-copy'}
                        size={13}
                        color={orderCopied ? '#FFFFFF' : SteadfastTheme.primaryDark}
                      />
                      <Text
                        style={[
                          styles.summaryMiniCopyText,
                          orderCopied && { color: '#FFFFFF' },
                        ]}
                      >
                        {orderCopied ? 'Copied' : 'All'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {productNames.length > 0 ? (
                  <View style={styles.summaryProductsWrap}>
                    {productNames.map((prodName, pIdx) => {
                      const itemKey = `${order._id}-${pIdx}`;
                      const isCopied = copiedKey === itemKey;
                      const copyValue = formatOrderCopyText(order.consignment_id, prodName);
                      return (
                        <Pressable
                          key={itemKey}
                          onPress={() => handleCopyProductValue(copyValue, itemKey, 'Product')}
                          style={({ pressed }) => [
                            styles.summaryProductRow,
                            isCopied && styles.summaryProductRowCopied,
                            pressed && { opacity: 0.78 },
                          ]}
                        >
                          <MaterialIcons
                            name="inventory-2"
                            size={15}
                            color={isCopied ? SteadfastTheme.success : SteadfastTheme.primaryDark}
                          />
                          <Text style={styles.summaryProductText} selectable>
                            {copyValue}
                          </Text>
                          <MaterialIcons
                            name={isCopied ? 'check-circle' : 'content-copy'}
                            size={15}
                            color={isCopied ? SteadfastTheme.success : SteadfastTheme.muted}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                ) : order.consignment_id ? (
                  <Pressable
                    onPress={() =>
                      handleCopyProductValue(String(order.consignment_id), orderKey, 'Consignment ID')
                    }
                    style={({ pressed }) => [
                      styles.summaryProductRow,
                      orderCopied && styles.summaryProductRowCopied,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <MaterialIcons name="local-shipping" size={15} color={SteadfastTheme.primaryDark} />
                    <Text style={styles.summaryProductText} selectable>
                      {order.consignment_id}
                    </Text>
                    <MaterialIcons
                      name={orderCopied ? 'check-circle' : 'content-copy'}
                      size={15}
                      color={orderCopied ? SteadfastTheme.success : SteadfastTheme.muted}
                    />
                  </Pressable>
                ) : (
                  <Text style={styles.summaryNoProduct}>No product name specified</Text>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.summaryFooterBtns}>
          <SButton
            label="Copy All Products"
            icon="content-copy"
            onPress={handleCopyAllSubmittedProducts}
          />
          <SButton
            label="Go to Orders"
            icon="arrow-forward"
            variant="mint"
            compact
            onPress={() => {
              setSubmittedSummaryOrders(null);
              router.push('/(tabs)');
            }}
          />
        </View>
      </SModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SteadfastTheme.primary,
  },
  headerActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: SteadfastTheme.radius.pill,
  },
  headerActionText: {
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
    paddingBottom: 40,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    marginBottom: 4,
  },
  reqLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: SteadfastTheme.primaryContainerSoft,
  },
  reqLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  textarea: {
    minHeight: 124,
    maxHeight: 260,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
    color: SteadfastTheme.onSurface,
  },
  helperStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  mintChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: SteadfastTheme.radius.pill,
  },
  mintChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  neutralChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.surfaceVariant,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: SteadfastTheme.radius.pill,
  },
  neutralChipBtnActive: {
    backgroundColor: SteadfastTheme.primaryContainerSoft,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
  },
  neutralChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  clearText: {
    fontSize: 13,
    fontWeight: '600',
    color: SteadfastTheme.muted,
    paddingHorizontal: 6,
  },
  expandBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  requiredHint: {
    marginTop: 8,
    fontSize: 11.5,
    color: SteadfastTheme.muted,
    fontWeight: '500',
  },
  errorCard: {
    marginTop: 12,
    backgroundColor: SteadfastTheme.errorContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
    borderRadius: SteadfastTheme.radius.md,
    padding: 12,
    gap: 6,
  },
  errorCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onErrorContainer,
  },
  errorItemRow: {
    paddingLeft: 4,
    gap: 1,
  },
  errorItemLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  errorItemReason: {
    fontSize: 12.5,
    color: SteadfastTheme.onErrorContainer,
    fontWeight: '500',
    lineHeight: 18,
  },
  addBtnWrap: {
    marginTop: 12,
  },
  addedSection: {
    marginTop: 18,
    gap: 10,
  },
  addedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  addedHeading: {
    fontSize: 14.5,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  addedCard: {
    padding: 13,
    gap: 6,
  },
  addedTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  addedName: {
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  addedMeta: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 1,
  },
  addedCod: {
    fontSize: 16,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  addedAddr: {
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
    lineHeight: 18,
  },
  addedItems: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  addedNote: {
    fontSize: 12,
    color: SteadfastTheme.muted,
  },
  addedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  actionMintBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 8,
  },
  actionMintText: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  actionNeutralBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: SteadfastTheme.surfaceVariant,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 8,
  },
  actionNeutralText: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
  },
  actionDangerBtn: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SteadfastTheme.errorContainer,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 7,
  },
  actionSubmitBtn: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SteadfastTheme.primary,
    borderRadius: SteadfastTheme.radius.sm,
    paddingVertical: 7,
  },
  editTwoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  summaryCountText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
  },
  summaryCopyAllPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: SteadfastTheme.radius.pill,
  },
  summaryCopyPillDone: {
    backgroundColor: SteadfastTheme.success,
    borderColor: SteadfastTheme.success,
  },
  summaryCopyAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  summaryList: {
    gap: 10,
  },
  summaryOrderCard: {
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    padding: 12,
    gap: 8,
  },
  summaryOrderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  summaryOrderNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryOrderNumText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  summaryCustomerName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  summaryOrderMeta: {
    fontSize: 11.5,
    color: SteadfastTheme.muted,
    marginTop: 1,
  },
  summaryMiniCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: SteadfastTheme.radius.pill,
  },
  summaryMiniCopyText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  summaryProductsWrap: {
    gap: 6,
  },
  summaryProductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  summaryProductRowCopied: {
    backgroundColor: SteadfastTheme.successContainer,
    borderColor: SteadfastTheme.successBorder,
  },
  summaryProductText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  summaryNoProduct: {
    fontSize: 12.5,
    fontStyle: 'italic',
    color: SteadfastTheme.muted,
    paddingHorizontal: 4,
  },
  summaryFooterBtns: {
    marginTop: 16,
    gap: 10,
  },
});
