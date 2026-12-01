import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProvider, useAppContext } from '@/shared/AppProvider';
import { Palette, Space } from '@/shared/theme';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { ready, initError } = useAppContext();

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Palette.brandGreen} />
        <Text style={styles.loadingText}>Initializing local database…</Text>
      </View>
    );
  }

  if (initError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Database Initialization Error</Text>
        <Text style={styles.errorBody}>{initError}</Text>
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Palette.surface },
        headerTintColor: Palette.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: Palette.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="business-setup" options={{ title: 'Business Profile' }} />
      <Stack.Screen name="products" options={{ title: 'Product Catalogue' }} />
      <Stack.Screen name="invoice/new" options={{ title: 'Invoice Editor' }} />
      <Stack.Screen name="invoice/preview" options={{ title: 'Preview & Issue' }} />
      <Stack.Screen name="invoice/[id]" options={{ title: 'Invoice Details' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.xl,
    backgroundColor: Palette.background,
    gap: Space.md,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 15,
  },
  errorTitle: {
    color: Palette.error,
    fontSize: 18,
    fontWeight: '700',
  },
  errorBody: {
    color: Palette.textPrimary,
    fontSize: 14,
    textAlign: 'center',
  },
});
