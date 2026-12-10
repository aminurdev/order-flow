import { MaterialIcons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import {
  SButton,
  SSegmentedControl,
  STextField,
  SteadfastLogoMark,
  triggerHaptic,
} from './steadfast-ui';

type LoginPortalRole = 'admin' | 'staff';

export function LoginScreen() {
  const { login } = useApp();
  const [roleTab, setRoleTab] = useState<LoginPortalRole>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      triggerHaptic('error');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      triggerHaptic('success');
    } catch (err: any) {
      setError(err?.message || 'Incorrect email or password.');
      triggerHaptic('error');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (target: LoginPortalRole) => {
    triggerHaptic('selection');
    setRoleTab(target);
    if (target === 'admin') {
      setEmail('admin@orderflow.app');
      setPassword('admin123');
    } else {
      setEmail('agent@orderflow.app');
      setPassword('agent123');
    }
    setError('');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View
            entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}
            style={styles.wrap}
          >
            {/* SteadFast-inspired Centered Emblem & Welcome */}
            <View style={styles.brandBlock}>
              <SteadfastLogoMark size={62} />
              <Text style={styles.title}>Login</Text>
              <Text style={styles.subtitle}>
                Manage your orders, parcels & SteadFast deliveries.
              </Text>
            </View>

            {/* Sliding Role Switcher (matching SteadFast Merchant / Moderator switcher) */}
            <SSegmentedControl<LoginPortalRole>
              value={roleTab}
              onChange={setRoleTab}
              options={[
                { key: 'admin', label: 'Admin', icon: 'storefront' },
                { key: 'staff', label: 'Staff Agent', icon: 'badge' },
              ]}
              style={{ marginBottom: 20 }}
            />

            {error ? (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={18} color={SteadfastTheme.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <STextField
                placeholder="Email address"
                leftIcon="mail-outline"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <STextField
                placeholder="Password"
                leftIcon="lock-outline"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
                rightSlot={
                  <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10}>
                    <MaterialIcons
                      name={showPass ? 'visibility-off' : 'visibility'}
                      size={20}
                      color={SteadfastTheme.muted}
                    />
                  </Pressable>
                }
                onSubmitEditing={handleSignIn}
                returnKeyType="go"
              />

              <SButton
                label={roleTab === 'admin' ? 'Login as Admin' : 'Login as Staff Agent'}
                onPress={handleSignIn}
                loading={loading}
                style={{ marginTop: 8 }}
              />
            </View>

            {/* Clean Demo Quick-Fill Strip */}
            <View style={styles.demoCard}>
              <Text style={styles.demoHint}>Quick fill demo account</Text>
              <View style={styles.demoRow}>
                <Pressable
                  onPress={() => fillDemo('admin')}
                  style={({ pressed }) => [
                    styles.demoPill,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <MaterialIcons name="storefront" size={14} color={SteadfastTheme.primaryDark} />
                  <Text style={styles.demoPillText}>Admin</Text>
                </Pressable>
                <Pressable
                  onPress={() => fillDemo('staff')}
                  style={({ pressed }) => [
                    styles.demoPill,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <MaterialIcons name="badge" size={14} color={SteadfastTheme.primaryDark} />
                  <Text style={styles.demoPillText}>Staff</Text>
                </Pressable>
              </View>
            </View>

            <Text style={styles.footerNote}>
              OrderFlow · SteadFast Order Management
            </Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: SteadfastTheme.surface,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  wrap: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 26,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
    letterSpacing: -0.4,
    marginTop: 18,
  },
  subtitle: {
    fontSize: 14,
    color: SteadfastTheme.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SteadfastTheme.errorContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.errorBorder,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: SteadfastTheme.radius.sm,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: SteadfastTheme.onErrorContainer,
    fontWeight: '600',
  },
  form: {
    width: '100%',
  },
  demoCard: {
    marginTop: 28,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: SteadfastTheme.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  demoHint: {
    fontSize: 12.5,
    color: SteadfastTheme.muted,
    fontWeight: '500',
  },
  demoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: SteadfastTheme.primaryContainer,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
  },
  demoPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 12,
    color: SteadfastTheme.muted,
    marginTop: 28,
  },
});
