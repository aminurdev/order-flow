import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  SButton,
  SCard,
  SChip,
  SConfirmModal,
  SHeader,
  SListRow,
  SModalSheet,
  SSegmentedControl,
  SStatusBadge,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { formatBDT, SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import {
  LineFieldKey,
  OrderInputMode,
  ProductInputMode,
  RequiredOrderFieldKey,
} from '@/types/models';
import {
  DEFAULT_REQUIRED_ORDER_FIELDS,
  REQUIRED_FIELD_META,
} from '@/utils/order-parser';

const LINE_FIELD_LABELS: Record<LineFieldKey, string> = {
  recipient_name: 'Customer Name',
  recipient_phone: 'Phone Number',
  recipient_address: 'Delivery Address',
  cod_amount: 'COD Amount (৳)',
  product_or_note: 'Product / Note',
};

export default function SettingsScreen() {
  const {
    user,
    isAdmin,
    isTestMode,
    settings,
    health,
    orders,
    products,
    apiBaseUrl,
    isSyncing,
    pendingSyncCount,
    lastSyncedAt,
    syncNow,
    updateSettings,
    refreshHealth,
    enterTestMode,
    exitTestMode,
    resetTestData,
    logout,
    showToast,
  } = useApp();

  const [formSheetOpen, setFormSheetOpen] = useState(false);
  const [defaultMode, setDefaultMode] = useState<OrderInputMode>(
    settings.defaultOrderInputMode
  );
  const [productMode, setProductMode] = useState<ProductInputMode>(
    settings.productInputMode
  );
  const [lineOrder, setLineOrder] = useState<LineFieldKey[]>(settings.lineByLineOrder);
  const [requiredFields, setRequiredFields] = useState<RequiredOrderFieldKey[]>(
    settings.requiredOrderFields && settings.requiredOrderFields.length > 0
      ? settings.requiredOrderFields
      : DEFAULT_REQUIRED_ORDER_FIELDS
  );
  const [autoCalcCod, setAutoCalcCod] = useState<boolean>(
    settings.autoCalculateCodFromProducts
  );
  const [defaultWeightInput, setDefaultWeightInput] = useState<string>(
    String(settings.defaultOrderWeight ?? 0.5)
  );
  const [saving, setSaving] = useState(false);
  const [togglingTestMode, setTogglingTestMode] = useState(false);
  const [confirmResetTestOpen, setConfirmResetTestOpen] = useState(false);
  const [resettingTest, setResettingTest] = useState(false);

  // SteadFast API configuration sheet state
  const [apiSheetOpen, setApiSheetOpen] = useState(false);
  const [apiKey, setApiKey] = useState(settings.steadfastApiKey || '');
  const [secretKey, setSecretKey] = useState(settings.steadfastSecretKey || '');
  const [showSecret, setShowSecret] = useState(false);
  const [baseUrl, setBaseUrl] = useState(
    settings.steadfastBaseUrl || 'https://portal.packzy.com/api/v1'
  );
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix || 'ORD');
  const [deliveryCharge, setDeliveryCharge] = useState(
    String(settings.defaultDeliveryCharge ?? 0)
  );
  const [savingApi, setSavingApi] = useState(false);
  const [pingingApi, setPingingApi] = useState(false);

  // Database stats & info bottom sheet state
  const [dbSheetOpen, setDbSheetOpen] = useState(false);
  const [refreshingDb, setRefreshingDb] = useState(false);

  useEffect(() => {
    setDefaultMode(settings.defaultOrderInputMode);
    setProductMode(settings.productInputMode);
    setLineOrder(settings.lineByLineOrder);
    setRequiredFields(
      settings.requiredOrderFields && settings.requiredOrderFields.length > 0
        ? settings.requiredOrderFields
        : DEFAULT_REQUIRED_ORDER_FIELDS
    );
    setAutoCalcCod(settings.autoCalculateCodFromProducts);
    setDefaultWeightInput(String(settings.defaultOrderWeight ?? 0.5));
    if (isAdmin) {
      setApiKey(settings.steadfastApiKey || '');
      setSecretKey(settings.steadfastSecretKey || '');
      setBaseUrl(settings.steadfastBaseUrl || 'https://portal.packzy.com/api/v1');
      setInvoicePrefix(settings.invoicePrefix || 'ORD');
      setDeliveryCharge(String(settings.defaultDeliveryCharge ?? 0));
    }
  }, [settings, isAdmin]);

  const orderStats = useMemo(() => {
    let pending = 0;
    let placed = 0;
    let totalCod = 0;
    for (const o of orders) {
      if (o.status === 'placed') placed++;
      else pending++;
      totalCod += Number(o.cod_amount || 0);
    }
    return { pending, placed, totalCod };
  }, [orders]);

  const handleSaveApiConfig = async () => {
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
      showToast('SteadFast API configuration saved', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save API configuration', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const handleTestApiPing = async () => {
    setPingingApi(true);
    try {
      const res = await api.steadfastPing();
      triggerHaptic('success');
      showToast(`SteadFast API reachable (${res.version})`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not reach SteadFast API', 'error');
    } finally {
      setPingingApi(false);
    }
  };

  const openDbSheet = async () => {
    setDbSheetOpen(true);
    setRefreshingDb(true);
    try {
      await refreshHealth();
    } finally {
      setRefreshingDb(false);
    }
  };

  const handleRefreshDb = async () => {
    setRefreshingDb(true);
    try {
      await Promise.all([syncNow({ silent: false }), refreshHealth()]);
      showToast('Synced with production database', 'success');
    } finally {
      setRefreshingDb(false);
    }
  };

  const moveLineField = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= lineOrder.length) return;
    triggerHaptic('selection');
    const copy = [...lineOrder];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setLineOrder(copy);
  };

  const toggleRequiredField = (key: RequiredOrderFieldKey) => {
    triggerHaptic('selection');
    setRequiredFields((prev) => {
      const exists = prev.includes(key);
      if (exists) {
        if (prev.length <= 1) {
          showToast('At least one field must be required', 'info');
          return prev;
        }
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleToggleTestMode = async (nextValue: boolean) => {
    if (togglingTestMode) return;
    setTogglingTestMode(true);
    try {
      if (nextValue) {
        await enterTestMode();
      } else {
        await exitTestMode();
      }
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Could not switch mode', 'error');
    } finally {
      setTogglingTestMode(false);
    }
  };

  const handleConfirmResetTest = async () => {
    setResettingTest(true);
    try {
      await resetTestData();
      setConfirmResetTestOpen(false);
      triggerHaptic('success');
    } catch (err: any) {
      showToast(err?.message || 'Could not reset Test DB', 'error');
    } finally {
      setResettingTest(false);
    }
  };

  const handleSaveFormPrefs = async () => {
    const parsedWeight = Number(defaultWeightInput.replace(',', '.').trim());
    if (Number.isNaN(parsedWeight) || parsedWeight <= 0 || parsedWeight > 1000) {
      showToast('Default weight must be between 0.01 and 1000 kg', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateSettings({
        defaultOrderInputMode: defaultMode,
        productInputMode: productMode,
        lineByLineOrder: lineOrder,
        requiredOrderFields: requiredFields,
        autoCalculateCodFromProducts: autoCalcCod,
        defaultOrderWeight: Math.round(parsedWeight * 1000) / 1000,
      });
      triggerHaptic('success');
      setFormSheetOpen(false);
      showToast('Order form settings updated', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const copyEmail = async () => {
    if (!user?.email) return;
    await Clipboard.setStringAsync(user.email).catch(() => {});
    triggerHaptic('light');
    showToast('Email copied', 'info');
  };

  const modeSummary =
    settings.defaultOrderInputMode === 'textarea' ? 'Quick Paste' : 'Manual Form';
  const prodSummary =
    settings.productInputMode === 'both'
      ? 'Select + Text'
      : settings.productInputMode === 'select'
      ? 'Multi-select only'
      : 'Manual text only';
  const weightSummary = `${settings.defaultOrderWeight ?? 0.5} kg`;

  return (
    <View style={styles.root}>
      <SHeader
        title="Profile"
        subtitle={isAdmin ? 'Workspace account & admin controls' : 'Account & preferences'}
      />

      <View style={styles.curvedSheet}>
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* SteadFast Verified Profile Card (matching 12.webp!) */}
          <SCard style={styles.profileCard}>
            <View style={styles.avatarRing}>
              <Text style={styles.avatarText}>
                {(user?.name || 'U').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.profileName}>{user?.name}</Text>
            <View style={{ marginTop: 6, flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              <SStatusBadge
                label={isTestMode ? '★ Test Admin (Unrestricted)' : isAdmin ? '★ Main Admin' : '★ Staff Member'}
                color={isTestMode ? SteadfastTheme.purple : SteadfastTheme.primaryDark}
                bg={isTestMode ? SteadfastTheme.purpleContainer : SteadfastTheme.primaryContainer}
                border={isTestMode ? SteadfastTheme.purpleBorder : SteadfastTheme.primaryBorder}
              />
            </View>
            <Pressable onPress={copyEmail} style={styles.emailCopyRow} hitSlop={8}>
              <Text style={styles.profileEmail}>{user?.email}</Text>
              <MaterialIcons name="content-copy" size={14} color={SteadfastTheme.primary} />
            </Pressable>
          </SCard>

          {/* Admin-only System & Infrastructure Controls */}
          {isAdmin ? (
            <View style={styles.groupCard}>
              <SListRow
                icon="vpn-key"
                title="SteadFast API"
                subtitle={
                  settings.hasSteadfastCredentials
                    ? 'API Key & Secret configured · Tap to edit'
                    : 'Tap to configure API Key & Secret Key'
                }
                rightSlot={
                  <SStatusBadge
                    label={settings.hasSteadfastCredentials ? 'Active' : 'Setup'}
                    color={
                      settings.hasSteadfastCredentials
                        ? SteadfastTheme.success
                        : SteadfastTheme.warning
                    }
                    bg={
                      settings.hasSteadfastCredentials
                        ? SteadfastTheme.successContainer
                        : SteadfastTheme.warningContainer
                    }
                    border={
                      settings.hasSteadfastCredentials
                        ? SteadfastTheme.successBorder
                        : SteadfastTheme.warningBorder
                    }
                  />
                }
                onPress={() => setApiSheetOpen(true)}
              />
              <View style={styles.divider} />
              <SListRow
                icon="storage"
                iconColor={
                  isTestMode
                    ? SteadfastTheme.purple
                    : health?.mode === 'mongodb'
                    ? SteadfastTheme.success
                    : SteadfastTheme.warning
                }
                iconBg={
                  isTestMode
                    ? SteadfastTheme.purpleContainer
                    : health?.mode === 'mongodb'
                    ? SteadfastTheme.successContainer
                    : SteadfastTheme.warningContainer
                }
                title="Database & Sync"
                subtitle={
                  isTestMode
                    ? `Isolated Test SQLite (${health?.dbName || 'orderflow_test_v1.db'})`
                    : pendingSyncCount > 0
                    ? `${pendingSyncCount} change(s) queued to sync`
                    : isSyncing
                    ? 'Syncing local cache with cloud…'
                    : lastSyncedAt
                    ? `SQLite cache synced · ${new Date(lastSyncedAt).toLocaleTimeString()}`
                    : 'Local SQLite cache + Production MongoDB'
                }
                rightSlot={
                  <SStatusBadge
                    label={
                      isTestMode
                        ? 'Test SQLite'
                        : pendingSyncCount > 0
                        ? `${pendingSyncCount} Pending`
                        : isSyncing
                        ? 'Syncing'
                        : 'Synced'
                    }
                    color={
                      isTestMode
                        ? SteadfastTheme.purple
                        : pendingSyncCount > 0
                        ? SteadfastTheme.warning
                        : SteadfastTheme.success
                    }
                    bg={
                      isTestMode
                        ? SteadfastTheme.purpleContainer
                        : pendingSyncCount > 0
                        ? SteadfastTheme.warningContainer
                        : SteadfastTheme.successContainer
                    }
                    border={
                      isTestMode
                        ? SteadfastTheme.purpleBorder
                        : pendingSyncCount > 0
                        ? SteadfastTheme.warningBorder
                        : SteadfastTheme.successBorder
                    }
                  />
                }
                onPress={openDbSheet}
              />
              <View style={styles.divider} />
              <SListRow
                icon="group"
                iconColor={SteadfastTheme.info}
                iconBg={SteadfastTheme.infoContainer}
                title="Team & Users"
                subtitle="Create and manage staff accounts"
                onPress={() => router.push('/users')}
              />
            </View>
          ) : null}

          {/* Preferences */}
          <View style={styles.groupCard}>
            <SListRow
              icon="tune"
              title="Order Input Form & Weight"
              subtitle={`${modeSummary} · ${prodSummary} · ${weightSummary}`}
              onPress={() => setFormSheetOpen(true)}
            />
          </View>

          {/* Local Test Mode (Isolated Test SQLite DB) */}
          <View style={styles.groupCard}>
            <SListRow
              icon="science"
              iconColor={SteadfastTheme.purple}
              iconBg={SteadfastTheme.purpleContainer}
              title="Test Mode (Local SQLite)"
              subtitle={
                isTestMode
                  ? 'Active · Isolated test DB · No restrictions'
                  : 'Work 100% locally in test SQLite DB without restrictions'
              }
              showChevron={false}
              rightSlot={
                <Switch
                  value={isTestMode}
                  disabled={togglingTestMode}
                  onValueChange={handleToggleTestMode}
                  trackColor={{
                    false: SteadfastTheme.outline,
                    true: SteadfastTheme.purpleBorder,
                  }}
                  thumbColor={isTestMode ? SteadfastTheme.purple : '#f4f3f4'}
                />
              }
            />
            {isTestMode ? (
              <>
                <View style={styles.divider} />
                <SListRow
                  icon="restart-alt"
                  iconColor={SteadfastTheme.warning}
                  iconBg={SteadfastTheme.warningContainer}
                  title="Reset Test Database"
                  subtitle="Clear test SQLite DB & restore sample orders/products"
                  onPress={() => setConfirmResetTestOpen(true)}
                />
              </>
            ) : null}
          </View>

          {/* Sign Out / Exit Test Mode */}
          <View style={styles.groupCard}>
            <SListRow
              icon="logout"
              title={isTestMode ? 'Exit Test Mode' : 'Sign out'}
              subtitle={
                isTestMode
                  ? 'Return to Live Mode (your live data stays untouched)'
                  : 'Log out from this device'
              }
              danger={!isTestMode}
              iconColor={isTestMode ? SteadfastTheme.purple : undefined}
              iconBg={isTestMode ? SteadfastTheme.purpleContainer : undefined}
              showChevron={false}
              onPress={logout}
            />
          </View>
        </ScrollView>
      </View>

      {/* Order Input Form Preferences Sheet */}
      <SModalSheet
        visible={formSheetOpen}
        title="Order Input Form"
        subtitle="Customize how New Order opens and parses lines"
        onClose={() => setFormSheetOpen(false)}
      >
        <Text style={styles.fieldLbl}>Default Form Mode</Text>
        <SSegmentedControl<OrderInputMode>
          value={defaultMode}
          onChange={setDefaultMode}
          options={[
            { key: 'textarea', label: 'Quick Paste', icon: 'content-paste' },
            { key: 'form', label: 'Manual Form', icon: 'edit-note' },
          ]}
        />

        <Text style={[styles.fieldLbl, { marginTop: 18 }]}>Product Input Mode</Text>
        <View style={styles.chipRow}>
          <SChip
            label="Select + Text"
            selected={productMode === 'both'}
            onPress={() => setProductMode('both')}
          />
          <SChip
            label="Multi-select only"
            selected={productMode === 'select'}
            onPress={() => setProductMode('select')}
          />
          <SChip
            label="Manual text only"
            selected={productMode === 'text'}
            onPress={() => setProductMode('text')}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Auto-calculate COD from products</Text>
          <Switch
            value={autoCalcCod}
            onValueChange={setAutoCalcCod}
            trackColor={{
              false: SteadfastTheme.outline,
              true: SteadfastTheme.primaryBorder,
            }}
            thumbColor={autoCalcCod ? SteadfastTheme.primary : '#f4f3f4'}
          />
        </View>

        <Text style={[styles.fieldLbl, { marginTop: 8 }]}>
          Default Order Weight (kg)
        </Text>
        <STextField
          placeholder="0.5"
          leftIcon="scale"
          value={defaultWeightInput}
          onChangeText={setDefaultWeightInput}
          keyboardType="decimal-pad"
          helper="Applied automatically to every submitted order (default: 0.5 kg)."
          containerStyle={{ marginBottom: 8 }}
        />
        <View style={[styles.chipRow, { marginBottom: 6 }]}>
          {['0.5', '1', '1.5', '2'].map((preset) => (
            <SChip
              key={preset}
              label={`${preset} kg`}
              selected={defaultWeightInput.trim() === preset}
              onPress={() => setDefaultWeightInput(preset)}
            />
          ))}
        </View>

        <Text style={[styles.fieldLbl, { marginTop: 14 }]}>
          Required Fields (blocks incomplete orders)
        </Text>
        <View style={styles.chipRow}>
          {REQUIRED_FIELD_META.map((field) => {
            const active = requiredFields.includes(field.key);
            return (
              <SChip
                key={field.key}
                label={field.label}
                icon={active ? 'check-circle' : 'radio-button-unchecked'}
                selected={active}
                onPress={() => toggleRequiredField(field.key)}
              />
            );
          })}
        </View>

        <Text style={[styles.fieldLbl, { marginTop: 14 }]}>
          Line-by-Line Paste Order
        </Text>
        <View style={styles.lineList}>
          {lineOrder.map((field, idx) => (
            <View key={field} style={styles.lineItem}>
              <View style={styles.lineNumBadge}>
                <Text style={styles.lineNum}>{idx + 1}</Text>
              </View>
              <Text style={styles.lineName}>{LINE_FIELD_LABELS[field]}</Text>
              <Pressable
                disabled={idx === 0}
                onPress={() => moveLineField(idx, -1)}
                style={[styles.arrowBtn, idx === 0 && { opacity: 0.28 }]}
              >
                <MaterialIcons name="keyboard-arrow-up" size={20} color={SteadfastTheme.onSurface} />
              </Pressable>
              <Pressable
                disabled={idx === lineOrder.length - 1}
                onPress={() => moveLineField(idx, 1)}
                style={[
                  styles.arrowBtn,
                  idx === lineOrder.length - 1 && { opacity: 0.28 },
                ]}
              >
                <MaterialIcons name="keyboard-arrow-down" size={20} color={SteadfastTheme.onSurface} />
              </Pressable>
            </View>
          ))}
        </View>

        <SButton
          label="Save Preferences"
          icon="check-circle"
          loading={saving}
          onPress={handleSaveFormPrefs}
          style={{ marginTop: 18 }}
        />
      </SModalSheet>

      {/* SteadFast API Configuration Bottom Sheet */}
      <SModalSheet
        visible={apiSheetOpen}
        title="SteadFast API Configuration"
        subtitle="Connect your SteadFast Courier portal (API v1)"
        onClose={() => setApiSheetOpen(false)}
      >
        <STextField
          label="Api-Key"
          placeholder="Paste Api-Key"
          value={apiKey}
          onChangeText={setApiKey}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <STextField
          label="Secret-Key"
          placeholder="Paste Secret-Key"
          value={secretKey}
          onChangeText={setSecretKey}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={!showSecret}
          rightSlot={
            <Pressable onPress={() => setShowSecret((v) => !v)} hitSlop={10}>
              <MaterialIcons
                name={showSecret ? 'visibility-off' : 'visibility'}
                size={20}
                color={SteadfastTheme.muted}
              />
            </Pressable>
          }
        />
        <STextField
          label="Base URL"
          value={baseUrl}
          onChangeText={setBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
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
          label="Save API Configuration"
          icon="check-circle"
          loading={savingApi}
          onPress={handleSaveApiConfig}
          style={{ marginTop: 6 }}
        />
        <SButton
          label="Test API Connection"
          variant="mintOutline"
          icon="wifi-tethering"
          compact
          loading={pingingApi}
          onPress={handleTestApiPing}
          style={{ marginTop: 10 }}
        />
      </SModalSheet>

      {/* Database Stats & Info Bottom Sheet */}
      <SModalSheet
        visible={dbSheetOpen}
        title="Database Storage"
        subtitle={
          isTestMode
            ? 'Isolated Local Test SQLite DB (Offline)'
            : health?.mode === 'mongodb'
            ? 'Connected to MongoDB'
            : 'Local JSON fallback storage'
        }
        onClose={() => setDbSheetOpen(false)}
      >
        <View
          style={[
            styles.dbBanner,
            isTestMode
              ? styles.dbBannerLocal
              : health?.mode === 'mongodb'
              ? styles.dbBannerCloud
              : styles.dbBannerLocal,
          ]}
        >
          <View style={styles.dbBannerTop}>
            <MaterialIcons
              name={isTestMode ? 'science' : health?.mode === 'mongodb' ? 'cloud-done' : 'dns'}
              size={20}
              color={
                isTestMode
                  ? SteadfastTheme.purple
                  : health?.mode === 'mongodb'
                  ? SteadfastTheme.success
                  : SteadfastTheme.warning
              }
            />
            <Text style={styles.dbBannerTitle}>
              {isTestMode
                ? 'Test SQLite DB Active'
                : health?.mode === 'mongodb'
                ? 'MongoDB Connected'
                : 'Local Mode Active'}
            </Text>
            <SStatusBadge
              label={isTestMode ? 'Local Only' : health?.connected ? 'Online' : 'Offline'}
              color={
                isTestMode
                  ? SteadfastTheme.purple
                  : health?.connected
                  ? SteadfastTheme.success
                  : SteadfastTheme.error
              }
              bg={
                isTestMode
                  ? SteadfastTheme.purpleContainer
                  : health?.connected
                  ? SteadfastTheme.successContainer
                  : SteadfastTheme.errorContainer
              }
              border={
                isTestMode
                  ? SteadfastTheme.purpleBorder
                  : health?.connected
                  ? SteadfastTheme.successBorder
                  : SteadfastTheme.errorBorder
              }
            />
          </View>
          {health?.message ? (
            <Text style={styles.dbBannerMsg}>{health.message}</Text>
          ) : null}
        </View>

        <View style={styles.dbStatsGrid}>
          <View style={styles.dbStatCard}>
            <Text style={[styles.dbStatVal, SteadfastTheme.tabularNums]}>
              {health?.counts?.orders ?? orders.length}
            </Text>
            <Text style={styles.dbStatLbl}>Orders</Text>
          </View>
          <View style={styles.dbStatCard}>
            <Text style={[styles.dbStatVal, SteadfastTheme.tabularNums]}>
              {health?.counts?.products ?? products.length}
            </Text>
            <Text style={styles.dbStatLbl}>Products</Text>
          </View>
          <View style={styles.dbStatCard}>
            <Text style={[styles.dbStatVal, SteadfastTheme.tabularNums]}>
              {health?.counts?.users ?? 0}
            </Text>
            <Text style={styles.dbStatLbl}>Users</Text>
          </View>
        </View>

        <View style={styles.dbInfoCard}>
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Database Name</Text>
            <Text style={styles.dbInfoVal} selectable>
              {health?.dbName || 'Unknown'}
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Storage Engine</Text>
            <Text style={styles.dbInfoVal}>
              {isTestMode ? 'Test SQLite (Isolated Local)' : 'SQLite Local Cache ↔ MongoDB'}
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Pending Sync Queue</Text>
            <Text style={[styles.dbInfoVal, SteadfastTheme.tabularNums]}>
              {pendingSyncCount === 0 ? 'All synced' : `${pendingSyncCount} pending`}
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Last Synced</Text>
            <Text style={[styles.dbInfoVal, SteadfastTheme.tabularNums]}>
              {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Not yet'}
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Order Queue</Text>
            <Text style={[styles.dbInfoVal, SteadfastTheme.tabularNums]}>
              {orderStats.pending} pending · {orderStats.placed} placed
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>Total Order COD</Text>
            <Text style={[styles.dbInfoVal, SteadfastTheme.tabularNums]}>
              {formatBDT(orderStats.totalCod)}
            </Text>
          </View>
          <View style={styles.dbInfoDivider} />
          <View style={styles.dbInfoRow}>
            <Text style={styles.dbInfoKey}>API Endpoint</Text>
            <Text style={styles.dbInfoVal} numberOfLines={1} selectable>
              {apiBaseUrl || 'Same Origin'}
            </Text>
          </View>
        </View>

        <SButton
          label={
            isTestMode
              ? 'Refresh Test DB Stats'
              : refreshingDb || isSyncing
              ? 'Syncing…'
              : 'Sync Now'
          }
          icon="sync"
          variant="mint"
          compact
          loading={refreshingDb || isSyncing}
          onPress={handleRefreshDb}
          style={{ marginTop: 14 }}
        />
      </SModalSheet>

      <SConfirmModal
        visible={confirmResetTestOpen}
        title="Reset Test Database"
        message="Clear all test orders, drafts, products, and users in the isolated test SQLite database and restore sample data? Your live data is never affected."
        confirmLabel="Reset Test DB"
        destructive
        loading={resettingTest}
        onConfirm={handleConfirmResetTest}
        onCancel={() => setConfirmResetTestOpen(false)}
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
  scroll: {
    padding: SteadfastTheme.space.lg,
    paddingBottom: 36,
    gap: 12,
  },
  profileCard: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  avatarRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 2,
    borderColor: SteadfastTheme.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarText: {
    fontSize: 26,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  profileName: {
    fontSize: 18,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  emailCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  profileEmail: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurfaceVariant,
    fontWeight: '500',
  },
  groupCard: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    overflow: 'hidden',
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  divider: {
    height: 1,
    backgroundColor: SteadfastTheme.divider,
    marginLeft: 68,
  },
  fieldLbl: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  switchLbl: {
    fontSize: 14.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  lineList: {
    gap: 7,
  },
  lineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: SteadfastTheme.radius.sm,
    gap: 10,
  },
  lineNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineNum: {
    fontSize: 12,
    fontWeight: '800',
    color: SteadfastTheme.primaryDark,
  },
  lineName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  dbBanner: {
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 13,
    marginBottom: 14,
  },
  dbBannerCloud: {
    backgroundColor: SteadfastTheme.successContainer,
    borderColor: SteadfastTheme.successBorder,
  },
  dbBannerLocal: {
    backgroundColor: SteadfastTheme.warningContainer,
    borderColor: SteadfastTheme.warningBorder,
  },
  dbBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dbBannerTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  dbBannerMsg: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 6,
    lineHeight: 17,
  },
  dbStatsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  dbStatCard: {
    flex: 1,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  dbStatVal: {
    fontSize: 22,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  dbStatLbl: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  dbInfoCard: {
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingHorizontal: 13,
    paddingVertical: 4,
  },
  dbInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
  },
  dbInfoKey: {
    fontSize: 13,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  dbInfoVal: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    textAlign: 'right',
  },
  dbInfoDivider: {
    height: 1,
    backgroundColor: SteadfastTheme.divider,
  },
});
