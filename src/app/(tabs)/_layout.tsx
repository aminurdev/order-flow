import { MaterialIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React, { ComponentProps, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { triggerHaptic } from '@/components/steadfast-ui';
import { CSS_EASE_OUT, SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';

type SteadfastTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>['tabBar']>
>[0];

const FAB_TRANSITION_BASE = {
  transform: [{ scale: 1 }],
  transitionProperty: 'transform',
  transitionDuration: '120ms',
  transitionTimingFunction: CSS_EASE_OUT,
} as const;

const FAB_TRANSITION_PRESSED = {
  transform: [{ scale: 0.93 }],
} as const;

function TabButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
      style={styles.tabSlot}
      hitSlop={4}
    >
      <View style={[styles.topIndicator, active && styles.topIndicatorActive]} />
      <MaterialIcons
        name={icon}
        size={23}
        color={active ? SteadfastTheme.primary : SteadfastTheme.muted}
      />
      <Text
        style={[styles.tabLabel, active && styles.tabLabelActive]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function CenterFabButton({
  active,
  onPress,
}: {
  active: boolean;
  onPress: () => void;
}) {
  const [pressed, setPressed] = useState(false);

  return (
    <View style={styles.fabSlot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New Order"
        accessibilityState={{ selected: active }}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={() => {
          triggerHaptic('light');
          onPress();
        }}
        hitSlop={8}
      >
        <Animated.View
          style={[
            styles.fabRing,
            FAB_TRANSITION_BASE,
            pressed && FAB_TRANSITION_PRESSED,
          ]}
        >
          <View style={[styles.fabInner, active && styles.fabInnerActive]}>
            <MaterialIcons
              name={active ? 'edit-note' : 'add'}
              size={28}
              color="#FFFFFF"
            />
          </View>
        </Animated.View>
      </Pressable>
      <Text
        style={[styles.fabCaption, active && styles.tabLabelActive]}
        numberOfLines={1}
      >
        New
      </Text>
    </View>
  );
}

/**
 * SteadFast signature 5-slot bottom navigation bar:
 * [Orders] [Products]  (+ New Order FAB)  [Courier] [Profile]
 */
function SteadfastTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
}: SteadfastTabBarProps) {
  const { isTestMode } = useApp();
  const activeRoute = state.routes[state.index]?.name;

  const navigateTab = (routeName: string) => {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return;
    const event = emitter.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!event.defaultPrevented) {
      navigateToTab(route.key);
    }
  };

  return (
    <View>
      {isTestMode ? (
        <Pressable
          onPress={() => navigateTab('settings')}
          style={styles.testBanner}
          accessibilityRole="button"
          accessibilityLabel="Test mode active, open settings"
        >
          <MaterialIcons name="science" size={13} color={SteadfastTheme.purple} />
          <Text style={styles.testBannerText} numberOfLines={1}>
            TEST MODE · Local SQLite · No Restrictions
          </Text>
          <Text style={styles.testBannerAction}>Manage</Text>
        </Pressable>
      ) : null}
      <View
        style={[
          styles.barWrap,
          { paddingBottom: Math.max(insets.bottom, 6) },
        ]}
      >
        <TabButton
          icon="home-filled"
          label="Orders"
          active={activeRoute === 'index'}
          onPress={() => navigateTab('index')}
        />
        <TabButton
          icon="inventory-2"
          label="Products"
          active={activeRoute === 'products'}
          onPress={() => navigateTab('products')}
        />

        <CenterFabButton
          active={activeRoute === 'create'}
          onPress={() => navigateTab('create')}
        />

        <TabButton
          icon="local-shipping"
          label="Courier"
          active={activeRoute === 'courier'}
          onPress={() => navigateTab('courier')}
        />
        <TabButton
          icon="person"
          label="Profile"
          active={activeRoute === 'settings'}
          onPress={() => navigateTab('settings')}
        />
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <SteadfastTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Orders' }} />
      <Tabs.Screen name="create" options={{ title: 'New Order' }} />
      <Tabs.Screen name="products" options={{ title: 'Products' }} />
      <Tabs.Screen name="courier" options={{ title: 'Courier' }} />
      <Tabs.Screen name="settings" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.purpleContainer,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.purpleBorder,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  testBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: SteadfastTheme.purple,
    letterSpacing: 0.2,
  },
  testBannerAction: {
    fontSize: 11,
    fontWeight: '800',
    color: SteadfastTheme.purple,
    textDecorationLine: 'underline',
  },
  barWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: SteadfastTheme.surface,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.outlineVariant,
    paddingTop: 4,
    paddingHorizontal: 6,
    boxShadow: SteadfastTheme.shadows.tabBar,
  },
  tabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 4,
    position: 'relative',
  },
  topIndicator: {
    position: 'absolute',
    top: -4,
    width: 34,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: 'transparent',
  },
  topIndicatorActive: {
    backgroundColor: SteadfastTheme.primary,
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: SteadfastTheme.muted,
    marginTop: 3,
  },
  tabLabelActive: {
    color: SteadfastTheme.primary,
    fontWeight: '700',
  },
  fabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  fabRing: {
    marginTop: -26,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: SteadfastTheme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: SteadfastTheme.shadows.fab,
  },
  fabInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabInnerActive: {
    backgroundColor: SteadfastTheme.primaryDark,
  },
  fabCaption: {
    fontSize: 11,
    fontWeight: '600',
    color: SteadfastTheme.muted,
    marginTop: 2,
  },
});
