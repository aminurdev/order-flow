import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { GoogleTheme } from '@/constants/google-theme';
import { FraudCheckResult } from '@/types/models';

export function triggerHaptic(type: 'selection' | 'light' | 'medium' | 'success' = 'light') {
  if (process.env.EXPO_OS === 'web') return;
  if (type === 'selection') {
    Haptics.selectionAsync().catch(() => {});
  } else if (type === 'success') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } else if (type === 'medium') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } else {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export function GCard({
  children,
  style,
  tonal,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tonal?: boolean;
}) {
  return <View style={[styles.card, tonal && styles.cardTonal, style]}>{children}</View>;
}

/**
 * Tactile pill button adhering to `expo-design-system`, `expo-animation`, and `mobile-app-ui-design`:
 * - 48pt primary / 44pt compact accessible touch targets
 * - Immediate press-in feedback (scale 0.97) + `pressRetentionOffset`
 * - Accessible role, label, disabled & busy state
 * - Tinted subtle boxShadow on filled CTAs
 */
export function GButton({
  label,
  onPress,
  variant = 'filled',
  icon,
  loading = false,
  disabled = false,
  compact = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'danger' | 'success';
  icon?: keyof typeof MaterialIcons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = disabled || loading;

  const bgMap = {
    filled: GoogleTheme.primary,
    tonal: GoogleTheme.primaryContainer,
    outlined: 'transparent',
    text: 'transparent',
    danger: GoogleTheme.error,
    success: GoogleTheme.success,
  };
  const fgMap = {
    filled: '#FFFFFF',
    tonal: GoogleTheme.onPrimaryContainer,
    outlined: GoogleTheme.onSurface,
    text: GoogleTheme.primary,
    danger: '#FFFFFF',
    success: '#FFFFFF',
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      pressRetentionOffset={8}
      onPress={() => {
        triggerHaptic(variant === 'danger' ? 'medium' : 'light');
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        compact && styles.btnCompact,
        { backgroundColor: bgMap[variant] },
        variant === 'filled' && styles.btnFilledShadow,
        variant === 'outlined' && styles.btnOutlined,
        pressed && !isDisabled && { opacity: 0.88, transform: [{ scale: 0.97 }] },
        isDisabled && { opacity: 0.45 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fgMap[variant]} />
      ) : icon ? (
        <MaterialIcons name={icon} size={compact ? 17 : 18} color={fgMap[variant]} />
      ) : null}
      <Text
        style={[
          styles.btnText,
          compact && styles.btnTextCompact,
          { color: fgMap[variant] },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function GChip({
  label,
  selected = false,
  onPress,
  color,
  bg,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
  bg?: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
}) {
  const resolvedBg =
    bg ?? (selected ? GoogleTheme.primaryContainer : GoogleTheme.surfaceVariant);
  const resolvedColor =
    color ?? (selected ? GoogleTheme.onPrimaryContainer : GoogleTheme.onSurfaceVariant);

  const content = (
    <View style={[styles.chip, { backgroundColor: resolvedBg }]}>
      {icon ? <MaterialIcons name={icon} size={15} color={resolvedColor} /> : null}
      <Text style={[styles.chipText, { color: resolvedColor }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={4}
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
      style={({ pressed }) => [pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] }]}
    >
      {content}
    </Pressable>
  );
}

/**
 * Clean soft-filled Google Material 3 Input with continuous corners and 48pt minimum height.
 */
export function GTextField({
  label,
  helper,
  error,
  leftIcon,
  rightSlot,
  containerStyle,
  style,
  ...props
}: TextInputProps & {
  label?: string;
  helper?: string;
  error?: string;
  leftIcon?: keyof typeof MaterialIcons.glyphMap;
  rightSlot?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View
        style={[
          styles.inputBox,
          props.multiline && styles.inputBoxMultiline,
          focused && styles.inputBoxFocused,
          Boolean(error) && styles.inputBoxError,
          props.editable === false && styles.inputBoxDisabled,
        ]}
      >
        {leftIcon ? (
          <MaterialIcons
            name={leftIcon}
            size={18}
            color={focused ? GoogleTheme.primary : GoogleTheme.muted}
            style={{ marginRight: GoogleTheme.space.sm, marginTop: props.multiline ? 4 : 0 }}
          />
        ) : null}
        <TextInput
          placeholderTextColor={GoogleTheme.muted}
          {...props}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[styles.input, props.multiline && styles.inputMultiline, style]}
        />
        {rightSlot ? <View style={{ marginLeft: GoogleTheme.space.sm }}>{rightSlot}</View> : null}
      </View>
      {error ? (
        <Text style={styles.fieldError} selectable>
          {error}
        </Text>
      ) : helper ? (
        <Text style={styles.fieldHelper}>{helper}</Text>
      ) : null}
    </View>
  );
}

/**
 * Full-width list row: highlights background on press instead of scaling (`expo-animation` §7).
 */
export function GListRow({
  icon,
  iconBg = GoogleTheme.surfaceContainer,
  iconColor = GoogleTheme.primary,
  title,
  subtitle,
  rightText,
  onPress,
  showChevron = true,
  danger = false,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  iconBg?: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
  rightText?: string;
  onPress?: () => void;
  showChevron?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
      disabled={!onPress}
      onPress={() => {
        triggerHaptic('light');
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.listRow,
        pressed && onPress && { backgroundColor: GoogleTheme.surfaceVariant },
      ]}
    >
      <View
        style={[
          styles.listRowIcon,
          { backgroundColor: danger ? GoogleTheme.errorContainer : iconBg },
        ]}
      >
        <MaterialIcons
          name={icon}
          size={20}
          color={danger ? GoogleTheme.error : iconColor}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={[styles.listRowTitle, danger && { color: GoogleTheme.error }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.listRowSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightText ? <Text style={styles.listRowRight}>{rightText}</Text> : null}
      {showChevron && onPress ? (
        <MaterialIcons name="chevron-right" size={22} color={GoogleTheme.muted} />
      ) : null}
    </Pressable>
  );
}

/**
 * Inline non-blocking error banner with Retry action (4-state pattern per `expo-data-fetching`).
 */
export function GInlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.inlineError}>
      <MaterialIcons name="error-outline" size={18} color={GoogleTheme.error} />
      <Text style={styles.inlineErrorText} selectable>
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          onPress={onRetry}
          hitSlop={8}
        >
          <Text style={styles.inlineErrorRetry}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function GSectionHeader({
  title,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action}
    </View>
  );
}

export function GEmptyState({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIconCircle}>
        <MaterialIcons name={icon} size={28} color={GoogleTheme.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
      {action ? <View style={{ marginTop: GoogleTheme.space.lg }}>{action}</View> : null}
    </View>
  );
}

export function GModalSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={styles.modalBackdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.modalCard}>
          <View style={styles.modalHandle} />
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{title}</Text>
              {subtitle ? <Text style={styles.modalSubtitle}>{subtitle}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              style={styles.modalCloseBtn}
              hitSlop={10}
            >
              <MaterialIcons name="close" size={20} color={GoogleTheme.onSurfaceVariant} />
            </Pressable>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: GoogleTheme.space.xxl }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function FraudBadgeCard({
  phone,
  result,
  onDismiss,
}: {
  phone: string;
  result: FraudCheckResult;
  onDismiss?: () => void;
}) {
  const hasHistory = result.delivery_ratio !== null && result.cancellation_ratio !== null;
  const deliveryRatio = result.delivery_ratio;
  const cancelRatio = result.cancellation_ratio;
  const reports = result.total_reports || 0;

  const categoryEntries: [string, number][] =
    result.fraud_categories &&
    !Array.isArray(result.fraud_categories) &&
    typeof result.fraud_categories === 'object'
      ? Object.entries(result.fraud_categories as Record<string, number>)
      : [];

  let badgeLabel = 'No History';
  let badgeColor: string = GoogleTheme.onSurfaceVariant;
  let badgeBg: string = GoogleTheme.surfaceVariant;

  if (reports > 0 || result.doubtful_reports) {
    badgeLabel = 'Reported';
    badgeColor = GoogleTheme.error;
    badgeBg = GoogleTheme.errorContainer;
  } else if (hasHistory && deliveryRatio !== null) {
    if (deliveryRatio < 50) {
      badgeLabel = 'High Cancel Rate';
      badgeColor = GoogleTheme.error;
      badgeBg = GoogleTheme.errorContainer;
    } else if (deliveryRatio < 80) {
      badgeLabel = 'Mixed History';
      badgeColor = GoogleTheme.warning;
      badgeBg = GoogleTheme.warningContainer;
    } else {
      badgeLabel = 'Good Record';
      badgeColor = GoogleTheme.success;
      badgeBg = GoogleTheme.successContainer;
    }
  }

  return (
    <View style={styles.fraudCard}>
      <View style={styles.fraudTop}>
        <Text style={[styles.fraudPhone, GoogleTheme.tabularNums]} selectable>
          {result.phone || phone}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: GoogleTheme.space.sm }}>
          <View style={[styles.fraudRiskPill, { backgroundColor: badgeBg }]}>
            <Text style={[styles.fraudRiskText, { color: badgeColor }]}>{badgeLabel}</Text>
          </View>
          {onDismiss ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss fraud check"
              onPress={onDismiss}
              hitSlop={10}
            >
              <MaterialIcons name="close" size={18} color={GoogleTheme.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {hasHistory ? (
        <>
          <View style={styles.fraudStatsRow}>
            <Text style={[styles.fraudStat, { color: GoogleTheme.success }]}>
              <Text style={[styles.fraudBold, GoogleTheme.tabularNums]}>
                {deliveryRatio}%
              </Text>{' '}
              delivered
            </Text>
            <Text style={styles.fraudDot}>·</Text>
            <Text style={[styles.fraudStat, { color: GoogleTheme.error }]}>
              <Text style={[styles.fraudBold, GoogleTheme.tabularNums]}>{cancelRatio}%</Text>{' '}
              cancelled
            </Text>
            {result.volume_range ? (
              <>
                <Text style={styles.fraudDot}>·</Text>
                <Text style={styles.fraudStat}>
                  <Text style={[styles.fraudBold, GoogleTheme.tabularNums]}>
                    {result.volume_range}
                  </Text>{' '}
                  parcels
                </Text>
              </>
            ) : null}
          </View>

          {result.delivered_count !== null && result.cancelled_count !== null ? (
            <Text
              style={[
                styles.fraudStat,
                GoogleTheme.tabularNums,
                { marginTop: GoogleTheme.space.xs, fontSize: 13 },
              ]}
            >
              Exact: {result.delivered_count} delivered, {result.cancelled_count} cancelled
            </Text>
          ) : null}

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, deliveryRatio ?? 0))}%`,
                  backgroundColor: badgeColor,
                },
              ]}
            />
          </View>
        </>
      ) : (
        <Text style={styles.fraudStat}>
          No finished parcel history found on SteadFast yet.
        </Text>
      )}

      {reports > 0 || categoryEntries.length > 0 ? (
        <Text style={styles.fraudWarningText} selectable>
          {reports} merchant report(s)
          {categoryEntries.length > 0
            ? `: ${categoryEntries
                .map(([k, v]) => `${k.replace(/_/g, ' ')} (${v})`)
                .join(', ')}`
            : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: GoogleTheme.surface,
    borderRadius: GoogleTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: GoogleTheme.outlineVariant,
    padding: GoogleTheme.space.lg,
  },
  cardTonal: {
    backgroundColor: GoogleTheme.surfaceContainer,
    borderColor: 'transparent',
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: GoogleTheme.space.sm,
    paddingVertical: GoogleTheme.space.md,
    paddingHorizontal: GoogleTheme.space.xl,
    borderRadius: GoogleTheme.radius.pill,
    minHeight: 48,
  },
  btnFilledShadow: {
    boxShadow: GoogleTheme.shadows.raised,
  },
  btnCompact: {
    paddingVertical: GoogleTheme.space.sm,
    paddingHorizontal: GoogleTheme.space.lg,
    minHeight: 40,
  },
  btnOutlined: {
    borderWidth: 1,
    borderColor: GoogleTheme.outline,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  btnTextCompact: {
    fontSize: 13,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GoogleTheme.space.xs,
    paddingHorizontal: GoogleTheme.space.md,
    paddingVertical: GoogleTheme.space.sm,
    borderRadius: GoogleTheme.radius.pill,
    minHeight: 36,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  fieldWrap: {
    marginBottom: GoogleTheme.space.md,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
    marginBottom: GoogleTheme.space.xs,
    marginLeft: 2,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.surfaceVariant,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: GoogleTheme.space.lg,
    minHeight: 48,
  },
  inputBoxMultiline: {
    alignItems: 'flex-start',
    paddingVertical: GoogleTheme.space.sm,
  },
  inputBoxFocused: {
    backgroundColor: GoogleTheme.surface,
    borderColor: GoogleTheme.primary,
  },
  inputBoxError: {
    borderColor: GoogleTheme.error,
  },
  inputBoxDisabled: {
    opacity: 0.6,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: GoogleTheme.onSurface,
    paddingVertical: GoogleTheme.space.sm,
  },
  inputMultiline: {
    minHeight: 88,
    textAlignVertical: 'top',
    paddingVertical: 4,
  },
  fieldHelper: {
    fontSize: 13,
    color: GoogleTheme.muted,
    marginTop: GoogleTheme.space.xs,
    marginLeft: 2,
  },
  fieldError: {
    fontSize: 13,
    color: GoogleTheme.error,
    marginTop: GoogleTheme.space.xs,
    marginLeft: 2,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GoogleTheme.space.md,
    paddingVertical: GoogleTheme.space.md,
    paddingHorizontal: GoogleTheme.space.lg,
    minHeight: 60,
  },
  listRowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  listRowSub: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  listRowRight: {
    fontSize: 13,
    fontWeight: '600',
    color: GoogleTheme.muted,
  },
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GoogleTheme.space.sm,
    backgroundColor: GoogleTheme.errorContainer,
    marginHorizontal: GoogleTheme.space.lg,
    marginVertical: GoogleTheme.space.sm,
    paddingHorizontal: GoogleTheme.space.md,
    paddingVertical: GoogleTheme.space.md,
    borderRadius: GoogleTheme.radius.sm,
    borderCurve: 'continuous',
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 13,
    color: GoogleTheme.onErrorContainer,
    fontWeight: '500',
  },
  inlineErrorRetry: {
    fontSize: 13,
    fontWeight: '700',
    color: GoogleTheme.error,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GoogleTheme.space.sm,
    paddingHorizontal: GoogleTheme.space.xs,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: GoogleTheme.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: GoogleTheme.space.xl,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: GoogleTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: GoogleTheme.space.md,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    color: GoogleTheme.onSurfaceVariant,
    textAlign: 'center',
    marginTop: GoogleTheme.space.xs,
    lineHeight: 20,
    maxWidth: 290,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: GoogleTheme.surface,
    borderTopLeftRadius: GoogleTheme.radius.xl,
    borderTopRightRadius: GoogleTheme.radius.xl,
    borderCurve: 'continuous',
    paddingHorizontal: GoogleTheme.space.xl,
    paddingTop: GoogleTheme.space.md,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: GoogleTheme.outline,
    alignSelf: 'center',
    marginBottom: GoogleTheme.space.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: GoogleTheme.space.lg,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  modalSubtitle: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: GoogleTheme.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fraudCard: {
    backgroundColor: GoogleTheme.canvas,
    borderRadius: GoogleTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: GoogleTheme.primaryBorder05,
    padding: GoogleTheme.space.md,
    marginTop: GoogleTheme.space.md,
  },
  fraudTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GoogleTheme.space.sm,
  },
  fraudPhone: {
    fontSize: 14,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  fraudRiskPill: {
    paddingHorizontal: GoogleTheme.space.md,
    paddingVertical: GoogleTheme.space.xs,
    borderRadius: GoogleTheme.radius.pill,
  },
  fraudRiskText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fraudStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: GoogleTheme.space.xs,
  },
  fraudStat: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
  },
  fraudBold: {
    fontWeight: '700',
  },
  fraudDot: {
    color: GoogleTheme.muted,
  },
  progressTrack: {
    height: 6,
    backgroundColor: GoogleTheme.outlineVariant,
    borderRadius: GoogleTheme.radius.pill,
    marginTop: GoogleTheme.space.md,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: GoogleTheme.radius.pill,
  },
  fraudWarningText: {
    marginTop: GoogleTheme.space.sm,
    fontSize: 13,
    color: GoogleTheme.error,
    fontWeight: '600',
  },
});
