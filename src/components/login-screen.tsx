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
  SModalSheet,
  STextField,
  SteadfastLogoMark,
  triggerHaptic,
} from './steadfast-ui';

export function LoginScreen() {
  const { login, enterTestMode, apiBaseUrl, saveApiUrl } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [enteringTest, setEnteringTest] = useState(false);
  const [error, setError] = useState('');

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(apiBaseUrl);
  const [savingServer, setSavingServer] = useState(false);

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

  const handleEnterTestMode = async () => {
    setError('');
    setEnteringTest(true);
    try {
      await enterTestMode();
      triggerHaptic('success');
    } catch (err: any) {
      setError(err?.message || 'Could not start Test Mode.');
      triggerHaptic('error');
    } finally {
      setEnteringTest(false);
    }
  };

  const openServerConfig = () => {
    setServerUrlInput(apiBaseUrl);
    setServerModalOpen(true);
  };

  const handleSaveServerUrl = async () => {
    setSavingServer(true);
    try {
      await saveApiUrl(serverUrlInput);
      setError('');
      setServerModalOpen(false);
    } finally {
      setSavingServer(false);
    }
  };

  const handleResetServerUrl = async () => {
    setSavingServer(true);
    try {
      await saveApiUrl('');
      setError('');
      setServerModalOpen(false);
    } finally {
      setSavingServer(false);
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
          <Animated.View
            entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}
            style={styles.wrap}
          >
            <View style={styles.brandBlock}>
              <SteadfastLogoMark size={62} />
              <Text style={styles.title}>Login</Text>
              <Text style={styles.subtitle}>
                Manage your orders, parcels & SteadFast deliveries.
              </Text>
            </View>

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
                label="Login"
                onPress={handleSignIn}
                loading={loading}
                disabled={enteringTest}
                style={{ marginTop: 8 }}
              />

              <SButton
                label="Enter Test Mode (Local SQLite)"
                icon="science"
                variant="mintOutline"
                compact
                loading={enteringTest}
                disabled={loading}
                onPress={handleEnterTestMode}
                style={{ marginTop: 12 }}
              />
            </View>

            <View style={styles.footerWrap}>
              {Platform.OS !== 'web' ? (
                <Pressable
                  onPress={openServerConfig}
                  style={({ pressed }) => [
                    styles.serverBtn,
                    pressed && { opacity: 0.7 },
                  ]}
                  hitSlop={8}
                >
                  <MaterialIcons name="dns" size={14} color={SteadfastTheme.onSurfaceVariant} />
                  <Text style={styles.serverBtnText} numberOfLines={1}>
                    Server: {apiBaseUrl || 'Default'}
                  </Text>
                </Pressable>
              ) : null}

              <Text style={styles.footerNote}>
                OrderFlow · SteadFast Order Management
              </Text>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <SModalSheet
        visible={serverModalOpen}
        title="Backend API Server URL"
        subtitle="Point this app to your deployed Node.js serverless backend"
        onClose={() => setServerModalOpen(false)}
      >
        <STextField
          label="Server Base URL"
          placeholder="https://orderflow-api.vercel.app"
          leftIcon="language"
          value={serverUrlInput}
          onChangeText={setServerUrlInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          helper="Leave blank and tap Reset to use EXPO_PUBLIC_API_URL."
        />
        <SButton
          label="Save Server URL"
          icon="check-circle"
          loading={savingServer}
          onPress={handleSaveServerUrl}
          style={{ marginTop: 6 }}
        />
        <SButton
          label="Reset to Default"
          variant="outlined"
          compact
          disabled={savingServer}
          onPress={handleResetServerUrl}
          style={{ marginTop: 10 }}
        />
      </SModalSheet>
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
    marginBottom: 28,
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
  footerWrap: {
    alignItems: 'center',
    marginTop: 28,
    gap: 10,
  },
  serverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: SteadfastTheme.radius.pill,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    maxWidth: '100%',
  },
  serverBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 12,
    color: SteadfastTheme.muted,
  },
});
