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
import { ProductPicker } from '@/components/product-picker';
import {
  FraudBadgeCard,
  SButton,
  SCard,
  SHeader,
  SSegmentedControl,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  FraudCheckResult,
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
  const { settings, products, drafts, createDraftsLocal, showToast } = useApp();

  const [mode, setMode] = useState<OrderInputMode>(settings.defaultOrderInputMode);

  // Quick Paste state
  const [rawText, setRawText] = useState('');
  const [showPasteProducts, setShowPasteProducts] = useState(false);
  const [pasteProducts, setPasteProducts] = useState<OrderProductItem[]>([]);
  const [pasteManualText, setPasteManualText] = useState('');
  const [pasteErrors, setPasteErrors] = useState<ValidationIssue[]>([]);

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
  const [formError, setFormError] = useState<string | null>(null);

  // Optional Fraud check (Manual Form)
  const [checkingFraud, setCheckingFraud] = useState(false);
  const [fraudResult, setFraudResult] = useState<{
    phone: string;
    data: FraudCheckResult;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);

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

  const parsedDrafts = useMemo(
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

  const handleAddPastedToDrafts = async () => {
    if (parsedDrafts.length === 0) {
      setPasteErrors([
        {
          index: 1,
          label: 'No order text found',
          reasons: ['Paste customer details (Name, Phone, Address) first.'],
        },
      ]);
      triggerHaptic('error');
      return;
    }

    const issues: ValidationIssue[] = [];
    const preparedPayload = parsedDrafts.map((draft, idx) => {
      const combinedProducts =
        parsedDrafts.length === 1 && pasteProducts.length > 0
          ? pasteProducts
          : draft.matchedProducts;

      const combinedManual = [
        draft.manualProductText,
        parsedDrafts.length === 1 ? pasteManualText.trim() : '',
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

      if (!check.isValid) {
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

    if (issues.length > 0) {
      setPasteErrors(issues);
      triggerHaptic('error');
      showToast(
        issues.length === 1
          ? 'Incomplete order — check missing fields'
          : `${issues.length} orders have missing fields`,
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await createDraftsLocal(preparedPayload);
      triggerHaptic('success');
      showToast(
        created.length === 1
          ? 'Added to Drafts — check, call & verify to submit'
          : `${created.length} orders added to Drafts`,
        'success'
      );
      setRawText('');
      setPasteProducts([]);
      setPasteManualText('');
      setShowPasteProducts(false);
      setPasteErrors([]);
      router.push({ pathname: '/(tabs)', params: { tab: 'drafts' } });
    } catch (err: any) {
      showToast(err?.message || 'Could not add draft', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveFormToDraft = async () => {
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

    if (!check.isValid) {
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

    setSubmitting(true);
    try {
      await createDraftsLocal([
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
      showToast('Added to Drafts — verify to send to database', 'success');
      setRecipientName('');
      setRecipientPhone('');
      setRecipientAddress('');
      setCodAmount('');
      setNote('');
      setFormProducts([]);
      setFormManualText('');
      setFraudResult(null);
      setFormError(null);
      setInvoice(generateInvoiceId(settings.invoicePrefix || 'ORD'));
      router.push({ pathname: '/(tabs)', params: { tab: 'drafts' } });
    } catch (err: any) {
      showToast(err?.message || 'Could not add draft', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const attachedCount = pasteProducts.reduce((s, p) => s + p.quantity, 0);
  const detectedCount = parsedDrafts.length;

  return (
    <View style={styles.root}>
      <SHeader
        title="New Order"
        subtitle={
          mode === 'textarea'
            ? 'Paste orders → Add to Drafts → Verify & Submit'
            : 'Enter order details to save as Draft'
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
            {/* Quick link to Drafts when user already has pending drafts */}
            {drafts.length > 0 ? (
              <Pressable
                onPress={() => router.push({ pathname: '/(tabs)', params: { tab: 'drafts' } })}
                style={({ pressed }) => [
                  styles.draftsLinkBanner,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.draftsLinkIcon}>
                  <MaterialIcons name="edit-note" size={18} color={SteadfastTheme.warning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.draftsLinkTitle}>
                    {drafts.length} {drafts.length === 1 ? 'Draft' : 'Drafts'} ready to check &amp; verify
                  </Text>
                  <Text style={styles.draftsLinkSub}>
                    Not in production DB yet · Tap to call, edit &amp; submit
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={SteadfastTheme.warning} />
              </Pressable>
            ) : null}

            {/* Sliding Mode Switcher */}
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
              /* MODE 1: OPTIMIZED QUICK PASTE -> COUNTED ADD BUTTON -> DRAFTS */
              <View>
                <SCard style={{ padding: 12 }}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardSectionTitle}>Paste Order Text</Text>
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
                    placeholder={`Nusrat Jahan\n01712345678\nHouse 14, Road 3, Mirpur, Dhaka\n1250\nCotton Panjabi (optional)`}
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

                {/* Clear Validation Error Card (shown only when incomplete data is blocked on Add) */}
                {pasteErrors.length > 0 ? (
                  <View style={styles.errorCard}>
                    <View style={styles.errorCardHeader}>
                      <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
                      <Text style={styles.errorCardTitle}>
                        Incomplete order data — cannot add yet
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
                    <Text style={styles.errorCardFoot}>
                      Fix the missing field(s) above or update Required Fields in Profile → Order Input Form.
                    </Text>
                  </View>
                ) : null}

                {/* Single Clean Add Button with Detected Count */}
                {detectedCount > 0 ? (
                  <View style={styles.addBtnWrap}>
                    <SButton
                      label={
                        detectedCount === 1
                          ? 'Add to Drafts (1)'
                          : `Add to Drafts (${detectedCount})`
                      }
                      icon="add-circle-outline"
                      loading={submitting}
                      onPress={handleAddPastedToDrafts}
                    />
                    <Text style={styles.draftFlowHint}>
                      Saved locally as Draft first — review, call &amp; verify before sending to the real database.
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : (
              /* MODE 2: CLEAN MANUAL FORM -> ADDS TO DRAFTS */
              <View style={{ gap: 12 }}>
                {formError ? (
                  <View style={styles.errorCard}>
                    <View style={styles.errorCardHeader}>
                      <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
                      <Text style={styles.errorCardTitle}>Incomplete order data</Text>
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
                  <Text style={styles.cardSectionTitle}>Parcel, COD &amp; Note</Text>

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
                      onChangeText={(v) => {
                        setCodAmount(v);
                        if (formError) setFormError(null);
                      }}
                      keyboardType="numeric"
                      containerStyle={{ flex: 1 }}
                    />
                    <STextField
                      label="Invoice ID"
                      placeholder="Auto"
                      value={invoice}
                      onChangeText={setInvoice}
                      containerStyle={{ flex: 1 }}
                    />
                  </View>

                  <STextField
                    label="Delivery Note"
                    placeholder="Optional note for rider"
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
                  label="Add to Drafts"
                  icon="add-circle-outline"
                  loading={submitting}
                  onPress={handleSaveFormToDraft}
                />
                <Text style={styles.draftFlowHint}>
                  Saved locally as Draft first — review, call &amp; verify before sending to the real database.
                </Text>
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
    paddingBottom: 36,
  },
  draftsLinkBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: SteadfastTheme.warningContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.warningBorder,
    borderRadius: SteadfastTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  draftsLinkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftsLinkTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: SteadfastTheme.onWarningContainer,
  },
  draftsLinkSub: {
    fontSize: 11.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 1,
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
    minHeight: 136,
    maxHeight: 280,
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
  errorCardFoot: {
    fontSize: 11.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  addBtnWrap: {
    marginTop: 14,
  },
  draftFlowHint: {
    textAlign: 'center',
    fontSize: 12,
    color: SteadfastTheme.muted,
    marginTop: 8,
    lineHeight: 17,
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
