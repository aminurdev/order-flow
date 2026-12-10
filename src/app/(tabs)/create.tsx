import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ProductPicker } from '@/components/product-picker';
import {
  FraudBadgeCard,
  SButton,
  SCard,
  SHeader,
  SSegmentedControl,
  SStatusBadge,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { formatBDT, SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  FraudCheckResult,
  OrderInputMode,
  OrderProductItem,
} from '@/types/models';
import {
  generateInvoiceId,
  parseLineByLineOrders,
  toEnglishDigits,
} from '@/utils/order-parser';

export default function CreateOrderScreen() {
  const { settings, products, refreshOrders, showToast } = useApp();

  const [mode, setMode] = useState<OrderInputMode>(settings.defaultOrderInputMode);

  // Quick Paste state
  const [rawText, setRawText] = useState('');
  const [showPasteProducts, setShowPasteProducts] = useState(false);
  const [pasteProducts, setPasteProducts] = useState<OrderProductItem[]>([]);
  const [pasteManualText, setPasteManualText] = useState('');

  // General Form state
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

  // Optional Fraud check
  const [checkingFraud, setCheckingFraud] = useState(false);
  const [fraudResult, setFraudResult] = useState<{
    phone: string;
    data: FraudCheckResult;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);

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

  const parsedDrafts = useMemo(
    () => parseLineByLineOrders(rawText, settings.lineByLineOrder, products),
    [rawText, settings.lineByLineOrder, products]
  );

  const validDrafts = useMemo(
    () => parsedDrafts.filter((d) => d.isValid),
    [parsedDrafts]
  );

  const handlePasteClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text?.trim()) {
        showToast('Clipboard is empty', 'info');
        return;
      }
      setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${text.trim()}` : text.trim()));
      triggerHaptic('light');
    } catch {
      showToast('Could not read clipboard', 'error');
    }
  };

  const runFraudCheck = async (phoneInput: string) => {
    const cleaned = toEnglishDigits(phoneInput).replace(/\D/g, '');
    const normalized =
      cleaned.startsWith('880') && cleaned.length === 13 ? cleaned.slice(2) : cleaned;
    if (!/^\d{11}$/.test(normalized)) {
      showToast('Need an 11-digit phone number', 'error');
      return;
    }
    setCheckingFraud(true);
    try {
      const data = await api.steadfastFraudCheck(normalized);
      setFraudResult({ phone: normalized, data });
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Fraud check failed', 'error');
    } finally {
      setCheckingFraud(false);
    }
  };

  const handleAcceptPaste = async () => {
    if (validDrafts.length === 0) {
      showToast('Include Name, 11-digit Phone, and Address', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = validDrafts.map((draft) => {
        const combinedProducts =
          validDrafts.length === 1 && pasteProducts.length > 0
            ? pasteProducts
            : draft.matchedProducts;

        const combinedManual = [
          draft.manualProductText,
          validDrafts.length === 1 ? pasteManualText.trim() : '',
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

        return {
          invoice: draft.invoice,
          recipient_name: draft.recipient_name,
          recipient_phone: draft.recipient_phone,
          recipient_address: draft.recipient_address,
          cod_amount: finalCod,
          products: combinedProducts,
          manualProductText: combinedManual,
          note: draft.note,
          rawInput: draft.rawBlock,
          source: 'message' as const,
        };
      });

      const res = await api.createOrders(payload);
      triggerHaptic('success');
      showToast(
        res.count === 1 ? 'Order saved' : `${res.count} orders saved`,
        'success'
      );
      setRawText('');
      setPasteProducts([]);
      setPasteManualText('');
      setShowPasteProducts(false);
      setFraudResult(null);
      await refreshOrders();
      router.push('/(tabs)');
    } catch (err: any) {
      showToast(err?.message || 'Could not save order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveForm = async () => {
    if (!recipientName.trim()) {
      showToast('Recipient name is required', 'error');
      return;
    }
    const cleanPhone = toEnglishDigits(recipientPhone).replace(/\D/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('880') && cleanPhone.length === 13
        ? cleanPhone.slice(2)
        : cleanPhone;
    if (!/^01\d{9}$/.test(normalizedPhone)) {
      showToast('Enter an 11-digit phone starting with 01', 'error');
      return;
    }
    if (!recipientAddress.trim()) {
      showToast('Address is required', 'error');
      return;
    }
    const parsedCod = Number(toEnglishDigits(codAmount || '0'));
    if (Number.isNaN(parsedCod) || parsedCod < 0 || parsedCod > 1_000_000) {
      showToast('COD must be 0–1,000,000 BDT', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await api.createOrders([
        {
          invoice: invoice.trim() || undefined,
          recipient_name: recipientName.trim(),
          recipient_phone: normalizedPhone,
          recipient_address: recipientAddress.trim(),
          cod_amount: parsedCod,
          products: formProducts,
          manualProductText: formManualText.trim(),
          note: note.trim(),
          source: 'call',
        },
      ]);
      triggerHaptic('success');
      showToast('Order saved', 'success');
      setRecipientName('');
      setRecipientPhone('');
      setRecipientAddress('');
      setCodAmount('');
      setNote('');
      setFormProducts([]);
      setFormManualText('');
      setFraudResult(null);
      setInvoice(generateInvoiceId(settings.invoicePrefix || 'ORD'));
      await refreshOrders();
      router.push('/(tabs)');
    } catch (err: any) {
      showToast(err?.message || 'Could not save order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openDraftInForm = () => {
    const first = parsedDrafts[0];
    if (!first) return;
    triggerHaptic('selection');
    setRecipientName(first.recipient_name);
    setRecipientPhone(first.recipient_phone);
    setRecipientAddress(first.recipient_address);
    setCodAmount(first.cod_amount ? String(first.cod_amount) : '');
    setFormManualText(
      [first.manualProductText, pasteManualText].filter(Boolean).join(', ')
    );
    setFormProducts(pasteProducts.length > 0 ? pasteProducts : first.matchedProducts);
    setNote(first.note);
    if (first.invoice) setInvoice(first.invoice);
    setMode('form');
  };

  const attachedCount = pasteProducts.reduce((s, p) => s + p.quantity, 0);

  return (
    <View style={styles.root}>
      <SHeader
        title="New Order"
        subtitle={
          mode === 'textarea'
            ? 'Paste one or multiple orders line-by-line'
            : 'Fill customer & parcel details'
        }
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
            {/* Sliding Mode Switcher */}
            <SSegmentedControl<OrderInputMode>
              value={mode}
              onChange={setMode}
              options={[
                { key: 'textarea', label: 'Quick Paste', icon: 'content-paste' },
                { key: 'form', label: 'Manual Form', icon: 'edit-note' },
              ]}
              style={{ marginBottom: 14 }}
            />

            {mode === 'textarea' ? (
              /* MODE 1: LINE-BY-LINE PASTE */
              <View>
                <SCard style={{ padding: 14 }}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardSectionTitle}>Smart Order Box</Text>
                    {parsedDrafts.length > 0 ? (
                      <SStatusBadge
                        label={`${validDrafts.length}/${parsedDrafts.length} ready`}
                        color={
                          validDrafts.length > 0
                            ? SteadfastTheme.success
                            : SteadfastTheme.warning
                        }
                        bg={
                          validDrafts.length > 0
                            ? SteadfastTheme.successContainer
                            : SteadfastTheme.warningContainer
                        }
                        border={
                          validDrafts.length > 0
                            ? SteadfastTheme.successBorder
                            : SteadfastTheme.warningBorder
                        }
                      />
                    ) : null}
                  </View>

                  <TextInput
                    value={rawText}
                    onChangeText={setRawText}
                    multiline
                    placeholder={`Paste customer order, one line each:\n\nNusrat Jahan\n01712345678\nHouse 14, Road 3, Mirpur, Dhaka\n1250\nCotton Panjabi Size L (optional)`}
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

                    {parsedDrafts.length <= 1 ? (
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
                          setFraudResult(null);
                        }}
                        hitSlop={8}
                      >
                        <Text style={styles.clearText}>Clear</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {showPasteProducts && parsedDrafts.length <= 1 ? (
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
                </SCard>

                {/* Live Parsed Preview Cards */}
                {parsedDrafts.length > 0 ? (
                  <Animated.View
                    entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
                    style={styles.previewWrap}
                  >
                    <Text style={styles.previewHeading}>
                      PARSED PREVIEW ({parsedDrafts.length})
                    </Text>

                    {parsedDrafts.map((draft, idx) => (
                      <SCard
                        key={idx}
                        style={[
                          styles.previewCard,
                          draft.warnings.length > 0 && {
                            borderColor: SteadfastTheme.errorBorder,
                          },
                        ]}
                      >
                        <View style={styles.previewTop}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <View
                              style={[
                                styles.indexBadge,
                                draft.warnings.length > 0 && {
                                  backgroundColor: SteadfastTheme.errorContainer,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.indexBadgeText,
                                  draft.warnings.length > 0 && {
                                    color: SteadfastTheme.error,
                                  },
                                ]}
                              >
                                {idx + 1}
                              </Text>
                            </View>
                            <Text style={styles.previewName} numberOfLines={1}>
                              {draft.recipient_name || 'Missing name'}
                            </Text>
                          </View>
                          <Text style={[styles.previewCod, SteadfastTheme.tabularNums]}>
                            {formatBDT(draft.cod_amount)}
                          </Text>
                        </View>

                        <View style={styles.previewMetaRow}>
                          <MaterialIcons name="phone-android" size={14} color={SteadfastTheme.muted} />
                          <Text style={[styles.previewSub, SteadfastTheme.tabularNums]}>
                            {draft.recipient_phone || 'Missing 11-digit phone'}
                          </Text>
                        </View>

                        <View style={styles.previewMetaRow}>
                          <MaterialIcons name="location-on" size={14} color={SteadfastTheme.muted} />
                          <Text style={styles.previewAddr} numberOfLines={2}>
                            {draft.recipient_address || 'Missing address'}
                          </Text>
                        </View>

                        {draft.warnings.length > 0 ? (
                          <View style={styles.warnBox}>
                            <MaterialIcons
                              name="error-outline"
                              size={14}
                              color={SteadfastTheme.error}
                            />
                            <Text style={styles.warnLine}>
                              {draft.warnings.join(' · ')}
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.previewActions}>
                            <Pressable
                              onPress={() => runFraudCheck(draft.recipient_phone)}
                              disabled={checkingFraud}
                              style={styles.previewMintAction}
                            >
                              <MaterialIcons
                                name="verified-user"
                                size={14}
                                color={SteadfastTheme.primaryDark}
                              />
                              <Text style={styles.previewMintActionText}>
                                {checkingFraud ? 'Checking…' : 'Risk Check'}
                              </Text>
                            </Pressable>
                            {parsedDrafts.length === 1 ? (
                              <Pressable
                                onPress={openDraftInForm}
                                style={styles.previewOutlineAction}
                              >
                                <MaterialIcons
                                  name="edit"
                                  size={14}
                                  color={SteadfastTheme.onSurfaceVariant}
                                />
                                <Text style={styles.previewOutlineActionText}>Edit Fields</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        )}
                      </SCard>
                    ))}

                    {fraudResult ? (
                      <View style={{ marginBottom: 12 }}>
                        <FraudBadgeCard
                          phone={fraudResult.phone}
                          result={fraudResult.data}
                          onDismiss={() => setFraudResult(null)}
                        />
                      </View>
                    ) : null}

                    <SButton
                      label={
                        validDrafts.length > 1
                          ? `Save ${validDrafts.length} Orders`
                          : 'Save Order'
                      }
                      icon="check-circle"
                      loading={submitting}
                      disabled={validDrafts.length === 0}
                      onPress={handleAcceptPaste}
                      style={{ marginTop: 4 }}
                    />
                  </Animated.View>
                ) : null}
              </View>
            ) : (
              /* MODE 2: CLEAN GROUPED FORM */
              <View style={{ gap: 14 }}>
                <SCard>
                  <Text style={styles.cardSectionTitle}>Customer Details</Text>
                  <STextField
                    label="Customer Name"
                    placeholder="e.g., Nusrat Jahan"
                    leftIcon="person-outline"
                    value={recipientName}
                    onChangeText={setRecipientName}
                  />

                  <STextField
                    label="Phone Number (11 digits)"
                    placeholder="01712345678"
                    leftIcon="phone-android"
                    value={recipientPhone}
                    onChangeText={setRecipientPhone}
                    keyboardType="phone-pad"
                    rightSlot={
                      <Pressable
                        onPress={() => runFraudCheck(recipientPhone)}
                        disabled={checkingFraud}
                        style={styles.inlineCheckPill}
                        hitSlop={6}
                      >
                        <Text style={styles.inlineCheckText}>
                          {checkingFraud ? '…' : 'Risk Check'}
                        </Text>
                      </Pressable>
                    }
                  />

                  {fraudResult ? (
                    <View style={{ marginBottom: 12 }}>
                      <FraudBadgeCard
                        phone={fraudResult.phone}
                        result={fraudResult.data}
                        onDismiss={() => setFraudResult(null)}
                      />
                    </View>
                  ) : null}

                  <STextField
                    label="Delivery Address"
                    placeholder="House, road, area, city"
                    leftIcon="location-on"
                    value={recipientAddress}
                    onChangeText={setRecipientAddress}
                    multiline
                    style={{ minHeight: 70 }}
                    containerStyle={{ marginBottom: 0 }}
                  />
                </SCard>

                <SCard>
                  <Text style={styles.cardSectionTitle}>Parcel & COD</Text>

                  <ProductPicker
                    catalog={products}
                    mode={settings.productInputMode}
                    selectedProducts={formProducts}
                    onChangeProducts={setFormProducts}
                    manualText={formManualText}
                    onChangeManualText={setFormManualText}
                  />

                  <View style={styles.twoCol}>
                    <STextField
                      label="COD Amount (৳)"
                      placeholder="1250"
                      value={codAmount}
                      onChangeText={setCodAmount}
                      keyboardType="numeric"
                      containerStyle={{ flex: 1, marginBottom: 0 }}
                    />
                    <STextField
                      label="Invoice ID"
                      placeholder="Auto"
                      value={invoice}
                      onChangeText={setInvoice}
                      containerStyle={{ flex: 1, marginBottom: 0 }}
                    />
                  </View>
                </SCard>

                <SButton
                  label="Save Order"
                  icon="check-circle"
                  loading={submitting}
                  onPress={handleSaveForm}
                />
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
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
    paddingBottom: 42,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    marginBottom: 10,
  },
  textarea: {
    minHeight: 168,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    padding: 14,
    fontSize: 14.5,
    lineHeight: 22,
    color: SteadfastTheme.onSurface,
  },
  helperStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  mintChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
    paddingVertical: 7,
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
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  previewWrap: {
    marginTop: 16,
  },
  previewHeading: {
    fontSize: 11.5,
    fontWeight: '700',
    color: SteadfastTheme.muted,
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 2,
  },
  previewCard: {
    padding: 14,
    marginBottom: 10,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  indexBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  previewName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  previewCod: {
    fontSize: 16.5,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 6,
  },
  previewSub: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurfaceVariant,
    fontWeight: '500',
  },
  previewAddr: {
    flex: 1,
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
    lineHeight: 18,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.errorContainer,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 10,
  },
  warnLine: {
    flex: 1,
    fontSize: 12,
    color: SteadfastTheme.onErrorContainer,
    fontWeight: '600',
  },
  previewActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
  },
  previewMintAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.primaryContainer,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  previewMintActionText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  previewOutlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SteadfastTheme.surfaceVariant,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  previewOutlineActionText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  inlineCheckPill: {
    backgroundColor: SteadfastTheme.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  inlineCheckText: {
    fontSize: 12,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
});
