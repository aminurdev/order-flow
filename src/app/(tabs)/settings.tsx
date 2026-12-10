import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
  SHeader,
  SListRow,
  SModalSheet,
  SSegmentedControl,
  SStatusBadge,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import {
  LineFieldKey,
  OrderInputMode,
  ProductInputMode,
} from '@/types/models';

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
    settings,
    health,
    updateSettings,
    refreshHealth,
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
  const [autoCalcCod, setAutoCalcCod] = useState<boolean>(
    settings.autoCalculateCodFromProducts
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDefaultMode(settings.defaultOrderInputMode);
    setProductMode(settings.productInputMode);
    setLineOrder(settings.lineByLineOrder);
    setAutoCalcCod(settings.autoCalculateCodFromProducts);
  }, [settings]);

  const moveLineField = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= lineOrder.length) return;
    triggerHaptic('selection');
    const copy = [...lineOrder];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setLineOrder(copy);
  };

  const handleSaveFormPrefs = async () => {
    setSaving(true);
    try {
      await updateSettings({
        defaultOrderInputMode: defaultMode,
        productInputMode: productMode,
        lineByLineOrder: lineOrder,
        autoCalculateCodFromProducts: autoCalcCod,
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
            <View style={{ marginTop: 6 }}>
              <SStatusBadge
                label={isAdmin ? '★ Main Admin' : '★ Staff Member'}
                color={SteadfastTheme.primaryDark}
                bg={SteadfastTheme.primaryContainer}
                border={SteadfastTheme.primaryBorder}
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
                icon="local-shipping"
                title="SteadFast Courier"
                subtitle={
                  settings.hasSteadfastCredentials
                    ? 'Balance, Risk Check, Tracking & Analytics'
                    : 'Tap to add API Key & Secret Key'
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
                onPress={() => router.push('/courier')}
              />
              <View style={styles.divider} />
              <SListRow
                icon="storage"
                iconColor={
                  health?.mode === 'mongodb'
                    ? SteadfastTheme.success
                    : SteadfastTheme.warning
                }
                iconBg={
                  health?.mode === 'mongodb'
                    ? SteadfastTheme.successContainer
                    : SteadfastTheme.warningContainer
                }
                title="Database Storage"
                subtitle={
                  health?.mode === 'mongodb'
                    ? `MongoDB (${health.dbName})`
                    : 'Local JSON mode · Add MONGODB_URI in .env'
                }
                rightSlot={
                  <SStatusBadge
                    label={health?.mode === 'mongodb' ? 'Cloud' : 'Local'}
                    color={
                      health?.mode === 'mongodb'
                        ? SteadfastTheme.success
                        : SteadfastTheme.warning
                    }
                    bg={
                      health?.mode === 'mongodb'
                        ? SteadfastTheme.successContainer
                        : SteadfastTheme.warningContainer
                    }
                    border={
                      health?.mode === 'mongodb'
                        ? SteadfastTheme.successBorder
                        : SteadfastTheme.warningBorder
                    }
                  />
                }
                showChevron={false}
                onPress={async () => {
                  await refreshHealth();
                  showToast(
                    health?.mode === 'mongodb'
                      ? `Connected to MongoDB (${health.dbName})`
                      : 'Running in Local Mode',
                    'info'
                  );
                }}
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

          {/* Preferences & Staff-safe Courier Tools */}
          <View style={styles.groupCard}>
            <SListRow
              icon="tune"
              title="Order Input Form"
              subtitle={`${modeSummary} · ${prodSummary}`}
              onPress={() => setFormSheetOpen(true)}
            />
            {!isAdmin ? (
              <>
                <View style={styles.divider} />
                <SListRow
                  icon="local-shipping"
                  title="Courier Lookup"
                  subtitle="Delivery risk check & parcel tracking"
                  onPress={() => router.push('/courier')}
                />
              </>
            ) : null}
          </View>

          {/* Sign Out */}
          <View style={styles.groupCard}>
            <SListRow
              icon="logout"
              title="Sign out"
              subtitle="Log out from this device"
              danger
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
});
