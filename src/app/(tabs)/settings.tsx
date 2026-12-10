import { MaterialIcons } from '@expo/vector-icons';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  GButton,
  GChip,
  GListRow,
  GModalSheet,
  triggerHaptic,
} from '@/components/google-ui';
import { GoogleTheme } from '@/constants/google-theme';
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
    triggerHaptic('light');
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

  const modeSummary =
    settings.defaultOrderInputMode === 'textarea' ? 'Quick Paste' : 'General Form';
  const prodSummary =
    settings.productInputMode === 'both'
      ? 'Select + Text'
      : settings.productInputMode === 'select'
      ? 'Multi-select only'
      : 'Manual text only';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
        </View>

        {/* Clean Google Account Header */}
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(user?.name || 'U').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{user?.name}</Text>
            <Text style={styles.profileSub}>
              {user?.email} · {isAdmin ? 'Admin' : 'Staff'}
            </Text>
          </View>
        </View>

        {/* Clean Grouped Rows */}
        <View style={styles.group}>
          <GListRow
            icon="tune"
            title="Order Input Form"
            subtitle={`${modeSummary} · ${prodSummary}`}
            onPress={() => setFormSheetOpen(true)}
          />
          <View style={styles.divider} />
          <GListRow
            icon="local-shipping"
            title="SteadFast Courier"
            subtitle={
              settings.hasSteadfastCredentials
                ? 'Balance, Fraud Check & Tracking'
                : isAdmin
                ? 'Tap to add API Key & Secret Key'
                : 'Fraud Check & Delivery Tracking'
            }
            onPress={() => router.push('/courier')}
          />
          {isAdmin ? (
            <>
              <View style={styles.divider} />
              <GListRow
                icon="group"
                title="Team & Users"
                subtitle="Create and manage login accounts"
                onPress={() => router.push('/users')}
              />
            </>
          ) : null}
          <View style={styles.divider} />
          <GListRow
            icon="storage"
            iconColor={
              health?.mode === 'mongodb' ? GoogleTheme.success : GoogleTheme.onSurfaceVariant
            }
            iconBg={
              health?.mode === 'mongodb'
                ? GoogleTheme.successContainer
                : GoogleTheme.surfaceVariant
            }
            title="Database"
            subtitle={
              health?.mode === 'mongodb'
                ? `MongoDB connected (${health.dbName})`
                : 'Local mode · Add MONGODB_URI in .env'
            }
            onPress={async () => {
              await refreshHealth();
              showToast(
                health?.mode === 'mongodb'
                  ? `Connected to MongoDB (${health.dbName})`
                  : 'Running in Local Mode (add MONGODB_URI in .env)',
                'info'
              );
            }}
            showChevron={false}
          />
        </View>

        <View style={styles.group}>
          <GListRow
            icon="logout"
            title="Sign out"
            danger
            showChevron={false}
            onPress={logout}
          />
        </View>
      </ScrollView>

      {/* Clean Focused Sheet: Order Input Form Preferences */}
      <GModalSheet
        visible={formSheetOpen}
        title="Order Input Form"
        subtitle="Customize how New Order opens and parses lines"
        onClose={() => setFormSheetOpen(false)}
      >
        <Text style={styles.fieldLbl}>Default Form</Text>
        <View style={styles.chipRow}>
          <GChip
            label="Quick Paste (Default)"
            selected={defaultMode === 'textarea'}
            onPress={() => setDefaultMode('textarea')}
          />
          <GChip
            label="General Form"
            selected={defaultMode === 'form'}
            onPress={() => setDefaultMode('form')}
          />
        </View>

        <Text style={[styles.fieldLbl, { marginTop: 18 }]}>Product Input</Text>
        <View style={styles.chipRow}>
          <GChip
            label="Select + Text"
            selected={productMode === 'both'}
            onPress={() => setProductMode('both')}
          />
          <GChip
            label="Multi-select only"
            selected={productMode === 'select'}
            onPress={() => setProductMode('select')}
          />
          <GChip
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
              false: GoogleTheme.outline,
              true: GoogleTheme.primaryContainer,
            }}
            thumbColor={autoCalcCod ? GoogleTheme.primary : '#f4f3f4'}
          />
        </View>

        <Text style={[styles.fieldLbl, { marginTop: 8 }]}>
          Line-by-Line Paste Order
        </Text>
        <View style={styles.lineList}>
          {lineOrder.map((field, idx) => (
            <View key={field} style={styles.lineItem}>
              <Text style={styles.lineNum}>{idx + 1}.</Text>
              <Text style={styles.lineName}>{LINE_FIELD_LABELS[field]}</Text>
              <Pressable
                disabled={idx === 0}
                onPress={() => moveLineField(idx, -1)}
                style={[styles.arrowBtn, idx === 0 && { opacity: 0.25 }]}
              >
                <MaterialIcons name="keyboard-arrow-up" size={20} color={GoogleTheme.onSurface} />
              </Pressable>
              <Pressable
                disabled={idx === lineOrder.length - 1}
                onPress={() => moveLineField(idx, 1)}
                style={[
                  styles.arrowBtn,
                  idx === lineOrder.length - 1 && { opacity: 0.25 },
                ]}
              >
                <MaterialIcons name="keyboard-arrow-down" size={20} color={GoogleTheme.onSurface} />
              </Pressable>
            </View>
          ))}
        </View>

        <GButton
          label="Save Preferences"
          loading={saving}
          onPress={handleSaveFormPrefs}
          style={{ marginTop: 18 }}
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
  scroll: {
    paddingBottom: 32,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.5,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: GoogleTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: GoogleTheme.primary,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  profileSub: {
    fontSize: 13.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  group: {
    marginHorizontal: GoogleTheme.space.lg,
    marginBottom: GoogleTheme.space.lg,
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: GoogleTheme.outlineVariant,
    marginLeft: 70,
  },
  fieldLbl: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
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
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
  lineList: {
    gap: 6,
  },
  lineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 8,
  },
  lineNum: {
    fontSize: 13.5,
    fontWeight: '700',
    color: GoogleTheme.primary,
    width: 18,
  },
  lineName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: GoogleTheme.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
