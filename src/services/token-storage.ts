import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'orderflow_auth_token_v1';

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
};
