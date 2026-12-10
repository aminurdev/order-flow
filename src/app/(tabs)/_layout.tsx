import { MaterialIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { GoogleTheme } from '@/constants/google-theme';

function TabIcon({
  name,
  focused,
}: {
  name: keyof typeof MaterialIcons.glyphMap;
  focused: boolean;
}) {
  return (
    <View style={[styles.pill, focused && styles.pillActive]}>
      <MaterialIcons
        name={name}
        size={22}
        color={focused ? GoogleTheme.onPrimaryContainer : GoogleTheme.onSurfaceVariant}
      />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: GoogleTheme.onSurface,
        tabBarInactiveTintColor: GoogleTheme.onSurfaceVariant,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          marginTop: 2,
          marginBottom: process.env.EXPO_OS === 'ios' ? 0 : 8,
        },
        tabBarStyle: {
          backgroundColor: GoogleTheme.surface,
          borderTopWidth: 1,
          borderTopColor: GoogleTheme.divider,
          height: process.env.EXPO_OS === 'ios' ? 84 : 68,
          paddingTop: 6,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Orders',
          tabBarIcon: ({ focused }) => <TabIcon name="inbox" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'New Order',
          tabBarIcon: ({ focused }) => <TabIcon name="add-circle-outline" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ focused }) => <TabIcon name="inventory-2" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ focused }) => <TabIcon name="settings" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: 58,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: GoogleTheme.primaryContainer,
  },
});
