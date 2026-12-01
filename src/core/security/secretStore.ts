import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEYS = {
  telegramBotToken: 'ramo.telegram.bot_token',
  authSession: 'ramo.auth.session',
} as const;

const memoryFallback = new Map<string, string>();

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    memoryFallback.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    memoryFallback.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export interface StoredAuthSession {
  email: string;
  name: string;
  picture?: string;
  signedInAt: string;
  idTokenVerifiedNote: string;
}

export const secretStore = {
  async setTelegramBotToken(token: string): Promise<void> {
    const clean = token.trim();
    if (!clean) {
      await deleteItem(KEYS.telegramBotToken);
      return;
    }
    await setItem(KEYS.telegramBotToken, clean);
  },

  async getTelegramBotToken(): Promise<string | null> {
    return getItem(KEYS.telegramBotToken);
  },

  async clearTelegramBotToken(): Promise<void> {
    await deleteItem(KEYS.telegramBotToken);
  },

  async setAuthSession(session: StoredAuthSession): Promise<void> {
    await setItem(KEYS.authSession, JSON.stringify(session));
  },

  async getAuthSession(): Promise<StoredAuthSession | null> {
    const raw = await getItem(KEYS.authSession);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredAuthSession;
    } catch {
      return null;
    }
  },

  async clearAuthSession(): Promise<void> {
    await deleteItem(KEYS.authSession);
  },
};
