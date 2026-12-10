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
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FraudBadgeCard,
  GButton,
  GTextField,
  triggerHaptic,
} from '@/components/google-ui';
import { ProductPicker } from '@/components/product-picker';
import { formatBDT, GoogleTheme } from '@/constants/google-theme';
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
      triggerHaptic('light');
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
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Clean Header + Compact Mode Toggle */}
      <View style={styles.header}>
        <Text style={styles.title}>New Order</Text>
        <View style={styles.toggle}>
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setMode('textarea');
            }}
            style={[styles.toggleBtn, mode === 'textarea' && styles.toggleBtnActive]}
          >
            <Text
              style={[
                styles.toggleText,
                mode === 'textarea' && styles.toggleTextActive,
              ]}
            >
              Paste
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setMode('form');
            }}
            style={[styles.toggleBtn, mode === 'form' && styles.toggleBtnActive]}
          >
            <Text
              style={[styles.toggleText, mode === 'form' && styles.toggleTextActive]}
            >
              Form
            </Text>
          </Pressable>
        </View>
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
          {mode === 'textarea' ? (
            /* MODE 1: ULTRA-CLEAN LINE-BY-LINE PASTE */
            <View>
              <TextInput
                value={rawText}
                onChangeText={setRawText}
                multiline
                placeholder={`Paste order details, one per line:\n\nCustomer Name\n01712345678\nFull delivery address\n1250\nProduct or note (optional)`}
                placeholderTextColor={GoogleTheme.muted}
                style={styles.textarea}
                textAlignVertical="top"
              />

              {/* Subtle 1-row helper strip */}
              <View style={styles.helperStrip}>
                <Pressable onPress={handlePasteClipboard} style={styles.actionLink}>
                  <MaterialIcons
                    name="content-paste"
                    size={16}
                    color={GoogleTheme.primary}
                  />
                  <Text style={styles.actionLinkText}>Paste</Text>
                </Pressable>

                {parsedDrafts.length <= 1 ? (
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      setShowPasteProducts((v) => !v);
                    }}
                    style={styles.actionLink}
                  >
                    <MaterialIcons
                      name={showPasteProducts ? 'expand-less' : 'add'}
                      size={17}
                      color={GoogleTheme.onSurfaceVariant}
                    />
                    <Text style={styles.actionLinkMuted}>
                      {attachedCount > 0 || pasteManualText.trim()
                        ? `Products (${attachedCount || 1})`
                        : 'Add products'}
                    </Text>
                  </Pressable>
                ) : null}

                <View style={{ flex: 1 }} />

                {rawText ? (
                  <Pressable
                    onPress={() => {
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

              {/* Crisp Minimal Parsed Preview */}
              {parsedDrafts.length > 0 ? (
                <View style={styles.previewWrap}>
                  {parsedDrafts.map((draft, idx) => (
                    <View key={idx} style={styles.previewCard}>
                      <View style={styles.previewTop}>
                        <Text style={styles.previewName} numberOfLines={1}>
                          {draft.recipient_name || 'Missing name'}
                        </Text>
                        <Text style={[styles.previewCod, GoogleTheme.tabularNums]}>
                          {formatBDT(draft.cod_amount)}
                        </Text>
                      </View>
                      <Text style={styles.previewSub}>
                        {draft.recipient_phone || 'Missing 11-digit phone'}
                      </Text>
                      <Text style={styles.previewAddr} numberOfLines={2}>
                        {draft.recipient_address || 'Missing address'}
                      </Text>

                      {draft.warnings.length > 0 ? (
                        <Text style={styles.warnLine}>
                          {draft.warnings.join(' · ')}
                        </Text>
                      ) : (
                        <View style={styles.previewLinks}>
                          <Pressable
                            onPress={() => runFraudCheck(draft.recipient_phone)}
                            disabled={checkingFraud}
                          >
                            <Text style={styles.inlineLink}>
                              {checkingFraud ? 'Checking…' : 'Fraud Check'}
                            </Text>
                          </Pressable>
                          {parsedDrafts.length === 1 ? (
                            <Pressable onPress={openDraftInForm}>
                              <Text style={styles.inlineLinkMuted}>Edit fields</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      )}
                    </View>
                  ))}

                  {fraudResult ? (
                    <FraudBadgeCard
                      phone={fraudResult.phone}
                      result={fraudResult.data}
                      onDismiss={() => setFraudResult(null)}
                    />
                  ) : null}

                  <GButton
                    label={
                      validDrafts.length > 1
                        ? `Accept ${validDrafts.length} Orders`
                        : 'Accept & Save Order'
                    }
                    loading={submitting}
                    disabled={validDrafts.length === 0}
                    onPress={handleAcceptPaste}
                    style={{ marginTop: 16 }}
                  />
                </View>
              ) : null}
            </View>
          ) : (
            /* MODE 2: CLEAN STRUCTURED FORM */
            <View>
              <GTextField
                label="Customer Name"
                placeholder="John Smith"
                value={recipientName}
                onChangeText={setRecipientName}
              />

              <GTextField
                label="Phone Number (11 digits)"
                placeholder="01712345678"
                value={recipientPhone}
                onChangeText={setRecipientPhone}
                keyboardType="phone-pad"
                rightSlot={
                  <Pressable
                    onPress={() => runFraudCheck(recipientPhone)}
                    disabled={checkingFraud}
                    hitSlop={8}
                  >
                    <Text style={styles.inlineLink}>
                      {checkingFraud ? '…' : 'Check'}
                    </Text>
                  </Pressable>
                }
              />

              {fraudResult ? (
                <View style={{ marginBottom: 14 }}>
                  <FraudBadgeCard
                    phone={fraudResult.phone}
                    result={fraudResult.data}
                    onDismiss={() => setFraudResult(null)}
                  />
                </View>
              ) : null}

              <GTextField
                label="Delivery Address"
                placeholder="House, road, area, city"
                value={recipientAddress}
                onChangeText={setRecipientAddress}
                multiline
                style={{ minHeight: 70 }}
              />

              <ProductPicker
                catalog={products}
                mode={settings.productInputMode}
                selectedProducts={formProducts}
                onChangeProducts={setFormProducts}
                manualText={formManualText}
                onChangeManualText={setFormManualText}
              />

              <View style={styles.twoCol}>
                <GTextField
                  label="COD Amount (৳)"
                  placeholder="1060"
                  value={codAmount}
                  onChangeText={setCodAmount}
                  keyboardType="numeric"
                  containerStyle={{ flex: 1 }}
                />
                <GTextField
                  label="Invoice ID"
                  placeholder="Auto"
                  value={invoice}
                  onChangeText={setInvoice}
                  containerStyle={{ flex: 1 }}
                />
              </View>

              <GTextField
                label="Note (optional)"
                placeholder="Delivery instructions"
                value={note}
                onChangeText={setNote}
              />

              <GButton
                label="Save Order"
                loading={submitting}
                onPress={handleSaveForm}
                style={{ marginTop: 4 }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingBottom: 12,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.5,
  },
  toggle: {
    flexDirection: 'row',
    backgroundColor: GoogleTheme.surfaceVariant,
    borderRadius: 999,
    padding: 3,
  },
  toggleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  toggleBtnActive: {
    backgroundColor: GoogleTheme.surface,
    boxShadow: GoogleTheme.shadows.subtle,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
  },
  toggleTextActive: {
    color: GoogleTheme.primary,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 40,
  },
  textarea: {
    minHeight: 180,
    backgroundColor: GoogleTheme.surfaceVariant,
    borderRadius: GoogleTheme.radius.lg,
    borderCurve: 'continuous',
    padding: GoogleTheme.space.lg,
    fontSize: 15,
    lineHeight: 22,
    color: GoogleTheme.onSurface,
  },
  helperStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  actionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  actionLinkMuted: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
  },
  clearText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.muted,
  },
  expandBox: {
    marginTop: 4,
    marginBottom: 8,
  },
  previewWrap: {
    marginTop: 8,
  },
  previewCard: {
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: GoogleTheme.primaryBorder05,
    padding: GoogleTheme.space.lg,
    marginBottom: GoogleTheme.space.md,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  previewName: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  previewCod: {
    fontSize: 16,
    fontWeight: '700',
    color: GoogleTheme.primary,
  },
  previewSub: {
    fontSize: 13.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 3,
  },
  previewAddr: {
    fontSize: 13.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 4,
    lineHeight: 19,
  },
  warnLine: {
    fontSize: 12.5,
    color: GoogleTheme.error,
    fontWeight: '600',
    marginTop: 8,
  },
  previewLinks: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 10,
  },
  inlineLink: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  inlineLinkMuted: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
});
