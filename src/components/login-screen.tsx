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
import { SafeAreaView } from 'react-native-safe-area-context';
import { GoogleTheme } from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { GButton, GTextField } from './google-ui';

export function LoginScreen() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err?.message || 'Incorrect email or password.');
    } finally {
      setLoading(false);
    }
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
          <View style={styles.wrap}>
            <View style={styles.logoCircle}>
              <MaterialIcons name="local-shipping" size={30} color={GoogleTheme.primary} />
            </View>

            <Text style={styles.title}>Sign in to OrderFlow</Text>
            <Text style={styles.subtitle}>
              Use the account created by your Admin
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <GTextField
                label="Email"
                placeholder="name@company.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <GTextField
                label="Password"
                placeholder="Enter password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
                rightSlot={
                  <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={8}>
                    <MaterialIcons
                      name={showPass ? 'visibility-off' : 'visibility'}
                      size={20}
                      color={GoogleTheme.muted}
                    />
                  </Pressable>
                }
                onSubmitEditing={handleSignIn}
                returnKeyType="go"
              />

              <GButton
                label="Sign in"
                onPress={handleSignIn}
                loading={loading}
                style={{ marginTop: 8 }}
              />
            </View>

            <View style={styles.demoWrap}>
              <Text style={styles.demoHint}>Quick fill demo account</Text>
              <View style={styles.demoRow}>
                <Pressable
                  onPress={() => {
                    setEmail('admin@orderflow.app');
                    setPassword('admin123');
                    setError('');
                  }}
                  style={styles.demoBtn}
                >
                  <Text style={styles.demoBtnText}>Admin</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setEmail('agent@orderflow.app');
                    setPassword('agent123');
                    setError('');
                  }}
                  style={styles.demoBtn}
                >
                  <Text style={styles.demoBtnText}>Staff Agent</Text>
                </Pressable>
              </View>
            </View>
          </View>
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
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: GoogleTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14.5,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 6,
    marginBottom: 28,
  },
  errorBox: {
    backgroundColor: GoogleTheme.errorContainer,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13.5,
    color: GoogleTheme.onErrorContainer,
    fontWeight: '500',
  },
  form: {
    width: '100%',
  },
  demoWrap: {
    marginTop: 32,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: GoogleTheme.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  demoHint: {
    fontSize: 12.5,
    color: GoogleTheme.muted,
  },
  demoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: GoogleTheme.surfaceVariant,
  },
  demoBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
  },
});
