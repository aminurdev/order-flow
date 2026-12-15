import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'orderflow_auth_token_v1';
const API_URL_KEY = 'orderflow_api_url_v1';
const TEST_MODE_KEY = 'orderflow_test_mode_v1';

/**
 * Per `expo-data-fetching`: Store sensitive auth tokens in `expo-secure-store`
 * on native iOS/Android, with AsyncStorage fallback on web.
 */
export const tokenStorage = {
  async getToken(): Promise<string | null> {
    if (process.env.EXPO_OS === 'web') {
      return AsyncStorage.getItem(TOKEN_KEY);
    }
    return SecureStore.getItemAsync(TOKEN_KEY);
  },

  async setToken(token: string): Promise<void> {
    if (process.env.EXPO_OS === 'web') {
      await AsyncStorage.setItem(TOKEN_KEY, token);
      return;
    }
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  },

  async removeToken(): Promise<void> {
    if (process.env.EXPO_OS === 'web') {
      await AsyncStorage.removeItem(TOKEN_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  },

  async getApiUrl(): Promise<string | null> {
    return AsyncStorage.getItem(API_URL_KEY);
  },

  async setApiUrl(url: string): Promise<void> {
    await AsyncStorage.setItem(API_URL_KEY, url.trim().replace(/\/+$/, ''));
  },

  async removeApiUrl(): Promise<void> {
    await AsyncStorage.removeItem(API_URL_KEY);
  },

  async getTestMode(): Promise<boolean> {
    const val = await AsyncStorage.getItem(TEST_MODE_KEY);
    return val === 'true';
  },

  async setTestMode(enabled: boolean): Promise<void> {
    if (enabled) {
      await AsyncStorage.setItem(TEST_MODE_KEY, 'true');
    } else {
      await AsyncStorage.removeItem(TEST_MODE_KEY);
    }
  },
};
