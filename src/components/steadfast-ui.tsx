import {
  CSS_EASE_OUT,
  EASE_IN_OUT,
  EASE_OUT,
  SteadfastTheme,
} from '@/constants/steadfast-theme';
import { FraudCheckResult } from '@/types/models';
import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  LayoutChangeEvent,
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
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  FadeIn,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

export function triggerHaptic(
  _type: 'selection' | 'light' | 'medium' | 'success' | 'error' = 'light'
) {
  // Haptics disabled for a quiet, distraction-free experience.
}

// Momentum projection & rubber-band worklets (expo-animation RECIPES)
function projectVelocity(velocity: number, decelerationRate = 0.998) {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  'worklet';
  return (
    (overshoot * dimension * constant) /
    (dimension + constant * Math.abs(overshoot))
  );
}

/**
 * Geometric SteadFast kite emblem rendered purely with crisp vector primitives.
 */
export function SteadfastLogoMark({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  const boxRadius = Math.round(size * 0.28);
  const iconSize = Math.round(size * 0.58);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: boxRadius,
        borderCurve: 'continuous',
        backgroundColor: inverted ? '#FFFFFF' : SteadfastTheme.primary,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: inverted ? SteadfastTheme.shadows.subtle : SteadfastTheme.shadows.raised,
      }}
    >
      <MaterialIcons
        name="near-me"
        size={iconSize}
        color={inverted ? SteadfastTheme.primary : '#FFFFFF'}
      />
    </View>
  );
}

const PRESS_SCALE_BASE = {
  transform: [{ scale: 1 }],
  transitionProperty: 'transform',
  transitionDuration: '120ms',
  transitionTimingFunction: CSS_EASE_OUT,
} as const;

const PRESS_SCALE_ACTIVE = {
  transform: [{ scale: 0.97 }],
} as const;

/**
 * Near-imperceptible press scale micro-animation (120ms CSS transition on UI thread).
 * Follows expo-animation §3 & §7: feedback on press-in, commit on press-out.
 */
export function SPressableScale({
  onPress,
  onLongPress,
  disabled = false,
  hitSlop,
  style,
  children,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
}: {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'tab' | 'link';
  accessibilityState?: { disabled?: boolean; busy?: boolean; selected?: boolean };
}) {
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      hitSlop={hitSlop}
      pressRetentionOffset={12}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        if (!disabled) setPressed(true);
      }}
      onPressOut={() => setPressed(false)}
      style={style}
    >
      <Animated.View
        style={[
          PRESS_SCALE_BASE,
          pressed && !disabled && PRESS_SCALE_ACTIVE,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function SCard({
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

export function SButton({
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
  variant?:
  | 'filled'
  | 'mint'
  | 'mintOutline'
  | 'outlined'
  | 'white'
  | 'text'
  | 'danger'
  | 'dangerSoft';
  icon?: keyof typeof MaterialIcons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [pressed, setPressed] = useState(false);
  const isDisabled = disabled || loading;

  const bgMap: Record<NonNullable<typeof variant>, string> = {
    filled: SteadfastTheme.primary,
    mint: SteadfastTheme.primaryContainer,
    mintOutline: SteadfastTheme.primaryContainerSoft,
    outlined: SteadfastTheme.surface,
    white: SteadfastTheme.surface,
    text: 'transparent',
    danger: SteadfastTheme.error,
    dangerSoft: SteadfastTheme.errorContainer,
  };
  const fgMap: Record<NonNullable<typeof variant>, string> = {
    filled: '#FFFFFF',
    mint: SteadfastTheme.onPrimaryContainer,
    mintOutline: SteadfastTheme.primaryDark,
    outlined: SteadfastTheme.onSurface,
    white: SteadfastTheme.primaryDark,
    text: SteadfastTheme.primaryDark,
    danger: '#FFFFFF',
    dangerSoft: SteadfastTheme.error,
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      pressRetentionOffset={10}
      onPressIn={() => {
        if (!isDisabled) setPressed(true);
      }}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        triggerHaptic(variant === 'danger' || variant === 'dangerSoft' ? 'medium' : 'light');
        onPress();
      }}
      style={style}
    >
      <Animated.View
        style={[
          styles.btn,
          PRESS_SCALE_BASE,
          compact && styles.btnCompact,
          { backgroundColor: bgMap[variant] },
          variant === 'filled' && styles.btnFilledShadow,
          variant === 'outlined' && styles.btnOutlined,
          variant === 'mintOutline' && styles.btnMintOutline,
          variant === 'dangerSoft' && styles.btnDangerSoft,
          pressed && !isDisabled && styles.btnPressed,
          isDisabled && { opacity: 0.48 },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={fgMap[variant]} />
        ) : icon ? (
          <MaterialIcons name={icon} size={compact ? 16 : 18} color={fgMap[variant]} />
        ) : null}
        <Text
          style={[
            styles.btnText,
            compact && styles.btnTextCompact,
            { color: fgMap[variant] },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Authentic SteadFast segmented control with UI-thread sliding emerald pill.
 * Uses Reanimated shared values (x + width on absolute childless pill) per expo-animation RECIPES.
 */
export function SSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: T; label: string; icon?: keyof typeof MaterialIcons.glyphMap }[];
  value: T;
  onChange: (key: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);
  const ready = useSharedValue(0);

  useEffect(() => {
    const target = layouts[value];
    if (!target) return;
    if (ready.get() === 0 || reduced) {
      indicatorX.set(target.x);
      indicatorW.set(target.width);
      ready.set(1);
    } else {
      indicatorX.set(
        withTiming(target.x, {
          duration: SteadfastTheme.motion.base,
          easing: EASE_IN_OUT,
          reduceMotion: ReduceMotion.System,
        })
      );
      indicatorW.set(
        withTiming(target.width, {
          duration: SteadfastTheme.motion.base,
          easing: EASE_IN_OUT,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  }, [value, layouts, indicatorX, indicatorW, ready, reduced]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: indicatorW.get(),
    opacity: ready.get(),
  }));

  const onItemLayout = (key: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) => {
      if (prev[key]?.x === x && prev[key]?.width === width) return prev;
      return { ...prev, [key]: { x, width } };
    });
  };

  return (
    <View style={[styles.segmentedTrack, style]}>
      <Animated.View pointerEvents="none" style={[styles.segmentedIndicator, pillStyle]} />
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active }}
            onLayout={onItemLayout(opt.key)}
            onPress={() => {
              if (!active) {
                triggerHaptic('selection');
                onChange(opt.key);
              }
            }}
            style={styles.segmentedItem}
          >
            {opt.icon ? (
              <MaterialIcons
                name={opt.icon}
                size={16}
                color={active ? '#FFFFFF' : SteadfastTheme.onSurfaceVariant}
              />
            ) : null}
            <Text
              style={[
                styles.segmentedLabel,
                active && styles.segmentedLabelActive,
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * SteadFast filter pill with optional live count badge (matching Parcels screen 7.webp).
 */
export function SFilterPill({
  label,
  count,
  selected = false,
  compact = false,
  onPress,
  icon,
}: {
  label: string;
  count?: number;
  selected?: boolean;
  compact?: boolean;
  onPress: () => void;
  icon?: keyof typeof MaterialIcons.glyphMap;
}) {
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count !== undefined ? `${label} (${count})` : label}
      accessibilityState={{ selected }}
      hitSlop={4}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
    >
      <Animated.View
        style={[
          styles.filterPill,
          compact && styles.filterPillCompact,
          PRESS_SCALE_BASE,
          selected && styles.filterPillSelected,
          pressed && PRESS_SCALE_ACTIVE,
        ]}
      >
        {icon ? (
          <MaterialIcons
            name={icon}
            size={compact ? 13 : 14}
            color={selected ? '#FFFFFF' : SteadfastTheme.onSurfaceVariant}
          />
        ) : null}
        <Text
          style={[
            styles.filterPillText,
            compact && styles.filterPillTextCompact,
            selected && styles.filterPillTextSelected,
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {count !== undefined ? (
          <View
            style={[
              styles.filterCountBadge,
              compact && styles.filterCountBadgeCompact,
              selected && styles.filterCountBadgeSelected,
            ]}
          >
            <Text
              style={[
                styles.filterCountText,
                compact && styles.filterCountTextCompact,
                SteadfastTheme.tabularNums,
                selected && styles.filterCountTextSelected,
              ]}
            >
              {count}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Crisp SteadFast bordered status pill (In Review, Booked, Delivered, Cancelled).
 */
export function SStatusBadge({
  label,
  color,
  bg,
  border,
  showDot = false,
  icon,
}: {
  label: string;
  color: string;
  bg: string;
  border?: string;
  showDot?: boolean;
  icon?: keyof typeof MaterialIcons.glyphMap;
}) {
  return (
    <View
      style={[
        styles.statusBadge,
        {
          backgroundColor: bg,
          borderColor: border ?? color + '33',
        },
      ]}
    >
      {showDot ? <View style={[styles.statusDot, { backgroundColor: color }]} /> : null}
      {icon ? <MaterialIcons name={icon} size={12} color={color} /> : null}
      <Text style={[styles.statusBadgeText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function SChip({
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
  const [pressed, setPressed] = useState(false);
  const resolvedBg =
    bg ?? (selected ? SteadfastTheme.primary : SteadfastTheme.surfaceVariant);
  const resolvedColor =
    color ?? (selected ? '#FFFFFF' : SteadfastTheme.onSurfaceVariant);

  const content = (
    <Animated.View
      style={[
        styles.chip,
        PRESS_SCALE_BASE,
        { backgroundColor: resolvedBg },
        pressed && PRESS_SCALE_ACTIVE,
      ]}
    >
      {icon ? <MaterialIcons name={icon} size={15} color={resolvedColor} /> : null}
      <Text style={[styles.chipText, { color: resolvedColor }]} numberOfLines={1}>
        {label}
      </Text>
    </Animated.View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={4}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
    >
      {content}
    </Pressable>
  );
}

export function STextField({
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
  const [focused, setFocused] = useState(false);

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
            color={focused ? SteadfastTheme.primary : SteadfastTheme.muted}
            style={{ marginRight: SteadfastTheme.space.sm, marginTop: props.multiline ? 4 : 0 }}
          />
        ) : null}
        <TextInput
          placeholderTextColor={SteadfastTheme.muted}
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
        {rightSlot ? <View style={{ marginLeft: SteadfastTheme.space.sm }}>{rightSlot}</View> : null}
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
 * Full-width list row: highlights background on press instead of scaling (expo-animation §7).
 */
export function SListRow({
  icon,
  iconBg = SteadfastTheme.primaryContainer,
  iconColor = SteadfastTheme.primaryDark,
  title,
  subtitle,
  rightSlot,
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
  rightSlot?: React.ReactNode;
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
        pressed && onPress && { backgroundColor: SteadfastTheme.surfaceSubtle },
      ]}
    >
      <View
        style={[
          styles.listRowIcon,
          { backgroundColor: danger ? SteadfastTheme.errorContainer : iconBg },
        ]}
      >
        <MaterialIcons
          name={icon}
          size={20}
          color={danger ? SteadfastTheme.error : iconColor}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={[styles.listRowTitle, danger && { color: SteadfastTheme.error }]}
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
      {rightSlot}
      {rightText ? <Text style={styles.listRowRight}>{rightText}</Text> : null}
      {showChevron && onPress ? (
        <MaterialIcons name="chevron-right" size={21} color={SteadfastTheme.muted} />
      ) : null}
    </Pressable>
  );
}

export function SInlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.inlineError}>
      <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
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

export function SSectionHeader({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action}
    </View>
  );
}

export function SEmptyState({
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
    <Animated.View
      entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}
      style={styles.emptyWrap}
    >
      <View style={styles.emptyIconCircle}>
        <MaterialIcons name={icon} size={30} color={SteadfastTheme.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
      {action ? <View style={{ marginTop: SteadfastTheme.space.lg }}>{action}</View> : null}
    </Animated.View>
  );
}

/**
 * SteadFast emerald top bar header with safe-area padding & crisp white typography.
 */
export function SHeader({
  title,
  subtitle,
  onBack,
  onTitlePress,
  rightSlot,
  bottomSlot,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onTitlePress?: () => void;
  rightSlot?: React.ReactNode;
  bottomSlot?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.headerShell, { paddingTop: Math.max(insets.top, 10) + 6 }]}>
      <View style={styles.headerRow}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => {
              triggerHaptic('light');
              onBack();
            }}
            style={({ pressed }) => [
              styles.headerBackBtn,
              pressed && { backgroundColor: 'rgba(255,255,255,0.24)' },
            ]}
            hitSlop={8}
          >
            <MaterialIcons name="arrow-back" size={22} color="#FFFFFF" />
          </Pressable>
        ) : null}

        <Pressable
          disabled={!onTitlePress}
          onPress={onTitlePress}
          style={{ flex: 1 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            {onTitlePress ? (
              <MaterialIcons name="content-copy" size={14} color="rgba(255,255,255,0.8)" />
            ) : null}
          </View>
          {subtitle ? (
            <Text style={styles.headerSub} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </Pressable>

        {rightSlot ? <View style={styles.headerRight}>{rightSlot}</View> : null}
      </View>
      {bottomSlot}
    </View>
  );
}

const SHEET_DISMISS_DISTANCE = 420;

/**
 * Interactive drag-to-dismiss bottom sheet using Gesture Handler v3 + Reanimated 4 worklets.
 */
export function SModalSheet({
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
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const translateY = useSharedValue(SHEET_DISMISS_DISTANCE);
  const startY = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      translateY.set(reduced ? 0 : SHEET_DISMISS_DISTANCE);
      if (!reduced) {
        translateY.set(
          withSpring(0, {
            duration: SteadfastTheme.motion.sheet,
            dampingRatio: 0.88,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    }
  }, [visible, translateY, reduced]);

  const handleClose = () => {
    if (reduced) {
      onClose();
      return;
    }
    translateY.set(
      withTiming(
        SHEET_DISMISS_DISTANCE,
        { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System },
        (finished) => {
          if (finished) scheduleOnRN(onClose);
        }
      )
    );
  };

  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    onActivate: () => {
      startY.set(translateY.get());
    },
    onUpdate: (e) => {
      const next = startY.get() + e.translationY;
      translateY.set(next >= 0 ? next : rubberband(next, SHEET_DISMISS_DISTANCE));
    },
    onDeactivate: (e) => {
      const projected = translateY.get() + projectVelocity(e.velocityY);
      if (projected > SHEET_DISMISS_DISTANCE * 0.34) {
        translateY.set(
          withSpring(
            SHEET_DISMISS_DISTANCE,
            {
              duration: 280,
              dampingRatio: 1,
              velocity: e.velocityY,
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            },
            (finished) => {
              if (finished) scheduleOnRN(onClose);
            }
          )
        );
      } else {
        translateY.set(
          withSpring(0, {
            duration: 280,
            dampingRatio: 0.85,
            velocity: e.velocityY,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    },
  });

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateY.get(),
      [0, SHEET_DISMISS_DISTANCE],
      [1, 0],
      Extrapolation.CLAMP
    ),
  }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={styles.modalRoot}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.modalBackdrop, backdropAnimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.modalCard,
            { paddingBottom: Math.max(insets.bottom, 16) },
            sheetAnimStyle,
          ]}
        >
          <GestureDetector gesture={pan}>
            <View style={styles.modalDragArea}>
              <View style={styles.modalHandle} />
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{title}</Text>
                  {subtitle ? <Text style={styles.modalSubtitle}>{subtitle}</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={handleClose}
                  style={styles.modalCloseBtn}
                  hitSlop={10}
                >
                  <MaterialIcons name="close" size={19} color={SteadfastTheme.onSurfaceVariant} />
                </Pressable>
              </View>
            </View>
          </GestureDetector>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: SteadfastTheme.space.lg }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Clean, simple confirmation modal replacing builtin Alert.alert / window.confirm.
 */
export function SConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      progress.set(
        reduced
          ? 1
          : withTiming(1, {
            duration: 160,
            easing: EASE_OUT,
            reduceMotion: ReduceMotion.System,
          })
      );
    } else {
      progress.set(0);
    }
  }, [visible, progress, reduced]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      {
        scale: interpolate(progress.get(), [0, 1], [0.95, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (!loading) onCancel();
      }}
    >
      <View style={styles.confirmRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.modalBackdrop, backdropAnimStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!loading) onCancel();
            }}
          />
        </Animated.View>

        <Animated.View style={[styles.confirmCard, cardAnimStyle]}>
          <View style={styles.confirmHeaderRow}>
            <View
              style={[
                styles.confirmIconBadge,
                {
                  backgroundColor: destructive
                    ? SteadfastTheme.errorContainer
                    : SteadfastTheme.primaryContainer,
                },
              ]}
            >
              <MaterialIcons
                name={destructive ? 'delete-outline' : 'help-outline'}
                size={20}
                color={destructive ? SteadfastTheme.error : SteadfastTheme.primaryDark}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.confirmTitle}>{title}</Text>
              {message ? <Text style={styles.confirmMessage}>{message}</Text> : null}
            </View>
          </View>

          <View style={styles.confirmActions}>
            <SButton
              label={cancelLabel}
              variant="outlined"
              compact
              disabled={loading}
              onPress={onCancel}
              style={{ flex: 1 }}
            />
            <SButton
              label={confirmLabel}
              variant={destructive ? 'danger' : 'filled'}
              compact
              loading={loading}
              onPress={onConfirm}
              style={{ flex: 1 }}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/**
 * Synchronized, GPU-only opacity pulse wrapper for skeleton loaders.
 * Animates only opacity (0.55 <-> 1.0) on a single shared value so bones stay
 * completely steady with zero layout shift or trembling.
 */
export function SSkeletonGroup({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      opacity.set(0.75);
      return;
    }
    opacity.set(
      withRepeat(
        withTiming(0.5, {
          duration: 950,
          easing: EASE_IN_OUT,
          reduceMotion: ReduceMotion.System,
        }),
        -1,
        true
      )
    );
  }, [opacity, reduced]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

/**
 * Fixed-dimension skeleton placeholder block. Use inside SSkeletonGroup.
 */
export function SSkeleton({
  width,
  height,
  radius = 8,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          borderCurve: 'continuous',
          backgroundColor: SteadfastTheme.surfaceContainerHigh,
        },
        style,
      ]}
    />
  );
}

/**
 * Delivery Risk / Fraud Check result card in SteadFast visual style with animated ratio bar.
 */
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

  const progress = useSharedValue(0);

  useEffect(() => {
    const pct = Math.min(100, Math.max(0, deliveryRatio ?? 0));
    progress.set(
      withTiming(pct, {
        duration: 420,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [deliveryRatio, progress]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progress.get()}%`,
  }));

  const categoryEntries: [string, number][] =
    result.fraud_categories &&
      !Array.isArray(result.fraud_categories) &&
      typeof result.fraud_categories === 'object'
      ? Object.entries(result.fraud_categories as Record<string, number>)
      : [];

  let badgeLabel = 'No History';
  let badgeColor: string = SteadfastTheme.onSurfaceVariant;
  let badgeBg: string = SteadfastTheme.surfaceVariant;
  let badgeBorder: string = SteadfastTheme.outline;

  if (reports > 0 || result.doubtful_reports) {
    badgeLabel = 'Reported Risk';
    badgeColor = SteadfastTheme.error;
    badgeBg = SteadfastTheme.errorContainer;
    badgeBorder = SteadfastTheme.errorBorder;
  } else if (hasHistory && deliveryRatio !== null) {
    if (deliveryRatio < 50) {
      badgeLabel = 'High Cancel';
      badgeColor = SteadfastTheme.error;
      badgeBg = SteadfastTheme.errorContainer;
      badgeBorder = SteadfastTheme.errorBorder;
    } else if (deliveryRatio < 80) {
      badgeLabel = 'Moderate Risk';
      badgeColor = SteadfastTheme.warning;
      badgeBg = SteadfastTheme.warningContainer;
      badgeBorder = SteadfastTheme.warningBorder;
    } else {
      badgeLabel = 'Trusted Buyer';
      badgeColor = SteadfastTheme.success;
      badgeBg = SteadfastTheme.successContainer;
      badgeBorder = SteadfastTheme.successBorder;
    }
  }

  return (
    <Animated.View
      entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
      style={styles.fraudCard}
    >
      <View style={styles.fraudTop}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.fraudIconBox, { backgroundColor: badgeBg }]}>
            <MaterialIcons name="verified-user" size={16} color={badgeColor} />
          </View>
          <Text style={[styles.fraudPhone, SteadfastTheme.tabularNums]} selectable>
            {result.phone || phone}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SStatusBadge
            label={badgeLabel}
            color={badgeColor}
            bg={badgeBg}
            border={badgeBorder}
          />
          {onDismiss ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss fraud check"
              onPress={onDismiss}
              hitSlop={10}
            >
              <MaterialIcons name="close" size={18} color={SteadfastTheme.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {hasHistory ? (
        <>
          <View style={styles.fraudStatsRow}>
            <Text style={[styles.fraudStat, { color: SteadfastTheme.success }]}>
              <Text style={[styles.fraudBold, SteadfastTheme.tabularNums]}>
                {deliveryRatio}%
              </Text>{' '}
              delivered
            </Text>
            <Text style={styles.fraudDot}>·</Text>
            <Text style={[styles.fraudStat, { color: SteadfastTheme.error }]}>
              <Text style={[styles.fraudBold, SteadfastTheme.tabularNums]}>
                {cancelRatio}%
              </Text>{' '}
              cancelled
            </Text>
            {result.volume_range ? (
              <>
                <Text style={styles.fraudDot}>·</Text>
                <Text style={styles.fraudStat}>
                  <Text style={[styles.fraudBold, SteadfastTheme.tabularNums]}>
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
                SteadfastTheme.tabularNums,
                { marginTop: 4, fontSize: 12.5 },
              ]}
            >
              Exact: {result.delivered_count} delivered, {result.cancelled_count} cancelled
            </Text>
          ) : null}

          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.progressFill,
                { backgroundColor: badgeColor },
                progressStyle,
              ]}
            />
          </View>
        </>
      ) : (
        <Text style={[styles.fraudStat, { marginTop: 8 }]}>
          No completed parcel history found on SteadFast yet.
        </Text>
      )}

      {reports > 0 || categoryEntries.length > 0 ? (
        <View style={styles.fraudWarningBox}>
          <MaterialIcons name="warning-amber" size={15} color={SteadfastTheme.error} />
          <Text style={styles.fraudWarningText} selectable>
            {reports} merchant report(s)
            {categoryEntries.length > 0
              ? `: ${categoryEntries
                .map(([k, v]) => `${k.replace(/_/g, ' ')} (${v})`)
                .join(', ')}`
              : ''}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: SteadfastTheme.space.lg,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  cardTonal: {
    backgroundColor: SteadfastTheme.primaryContainerSoft,
    borderColor: SteadfastTheme.primaryBorder,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SteadfastTheme.space.sm,
    paddingVertical: 13,
    paddingHorizontal: SteadfastTheme.space.xl,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    minHeight: 48,
  },
  btnFilledShadow: {
    boxShadow: SteadfastTheme.shadows.raised,
  },
  btnCompact: {
    paddingVertical: 9,
    paddingHorizontal: SteadfastTheme.space.md,
    minHeight: 40,
    borderRadius: SteadfastTheme.radius.sm,
  },
  btnOutlined: {
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
  },
  btnMintOutline: {
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
  },
  btnDangerSoft: {
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
  },
  btnPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.92,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  btnTextCompact: {
    fontSize: 13,
    fontWeight: '600',
  },

  // Segmented Control
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 4,
    position: 'relative',
  },
  segmentedIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    backgroundColor: SteadfastTheme.primary,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
  },
  segmentedItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    zIndex: 1,
  },
  segmentedLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  segmentedLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Filter Pills
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
  },
  filterPillCompact: {
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  filterPillSelected: {
    backgroundColor: SteadfastTheme.primary,
    borderColor: SteadfastTheme.primary,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  filterPillTextCompact: {
    fontSize: 12,
  },
  filterPillTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterCountBadge: {
    backgroundColor: SteadfastTheme.primaryContainer,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: SteadfastTheme.radius.pill,
    minWidth: 22,
    alignItems: 'center',
  },
  filterCountBadgeCompact: {
    paddingHorizontal: 5,
    minWidth: 18,
  },
  filterCountBadgeSelected: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  filterCountText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  filterCountTextCompact: {
    fontSize: 11,
  },
  filterCountTextSelected: {
    color: '#FFFFFF',
  },

  // Status Badge
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: SteadfastTheme.radius.pill,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  // Chips
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SteadfastTheme.space.xs,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: SteadfastTheme.radius.pill,
    minHeight: 36,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },

  // Inputs
  fieldWrap: {
    marginBottom: SteadfastTheme.space.md,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
    marginBottom: 5,
    marginLeft: 2,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    minHeight: 48,
  },
  inputBoxMultiline: {
    alignItems: 'flex-start',
    paddingVertical: SteadfastTheme.space.sm,
  },
  inputBoxFocused: {
    backgroundColor: SteadfastTheme.surface,
    borderColor: SteadfastTheme.primary,
    borderWidth: 1.5,
  },
  inputBoxError: {
    borderColor: SteadfastTheme.error,
  },
  inputBoxDisabled: {
    opacity: 0.6,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: SteadfastTheme.onSurface,
    paddingVertical: 10,
  },
  inputMultiline: {
    minHeight: 82,
    textAlignVertical: 'top',
    paddingVertical: 4,
  },
  fieldHelper: {
    fontSize: 12,
    color: SteadfastTheme.muted,
    marginTop: 4,
    marginLeft: 2,
  },
  fieldError: {
    fontSize: 12.5,
    color: SteadfastTheme.error,
    marginTop: 4,
    marginLeft: 2,
  },

  // List Row
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SteadfastTheme.space.md,
    paddingVertical: 13,
    paddingHorizontal: SteadfastTheme.space.lg,
    minHeight: 60,
  },
  listRowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  listRowSub: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  listRowRight: {
    fontSize: 13,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },

  // Inline Error
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SteadfastTheme.space.sm,
    backgroundColor: SteadfastTheme.errorContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
    marginHorizontal: SteadfastTheme.space.lg,
    marginVertical: SteadfastTheme.space.sm,
    paddingHorizontal: SteadfastTheme.space.md,
    paddingVertical: SteadfastTheme.space.md,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 13,
    color: SteadfastTheme.onErrorContainer,
    fontWeight: '500',
  },
  inlineErrorRetry: {
    fontSize: 13,
    fontWeight: '700',
    color: SteadfastTheme.error,
  },

  // Section Header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SteadfastTheme.space.sm,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },

  // Empty State
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: SteadfastTheme.space.xl,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SteadfastTheme.space.md,
  },
  emptyTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: SteadfastTheme.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 5,
    lineHeight: 20,
    maxWidth: 290,
  },

  // SteadFast Emerald Header
  headerShell: {
    backgroundColor: SteadfastTheme.primary,
    paddingHorizontal: SteadfastTheme.space.lg,
    paddingBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.84)',
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  // Modal Sheet
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    backgroundColor: 'rgba(6, 30, 22, 0.45)',
  },
  modalCard: {
    backgroundColor: SteadfastTheme.surface,
    borderTopLeftRadius: SteadfastTheme.radius.xl,
    borderTopRightRadius: SteadfastTheme.radius.xl,
    borderCurve: 'continuous',
    paddingHorizontal: SteadfastTheme.space.xl,
    paddingTop: SteadfastTheme.space.sm,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  modalDragArea: {
    paddingTop: 4,
    paddingBottom: 6,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: SteadfastTheme.outline,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  modalSubtitle: {
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SteadfastTheme.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Confirm Modal
  confirmRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SteadfastTheme.space.xl,
  },
  confirmCard: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    padding: SteadfastTheme.space.xl,
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    boxShadow: SteadfastTheme.shadows.toast,
    gap: 18,
  },
  confirmHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  confirmIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  confirmMessage: {
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 4,
    lineHeight: 19,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },

  // Fraud Card
  fraudCard: {
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 14,
    marginTop: 8,
  },
  fraudTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fraudIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fraudPhone: {
    fontSize: 14.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  fraudStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  fraudStat: {
    fontSize: 13,
    color: SteadfastTheme.onSurfaceVariant,
  },
  fraudBold: {
    fontWeight: '700',
  },
  fraudDot: {
    color: SteadfastTheme.muted,
  },
  progressTrack: {
    height: 7,
    backgroundColor: SteadfastTheme.surfaceVariant,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  fraudWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: SteadfastTheme.errorContainer,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  fraudWarningText: {
    flex: 1,
    fontSize: 12.5,
    color: SteadfastTheme.onErrorContainer,
    fontWeight: '600',
  },
});
