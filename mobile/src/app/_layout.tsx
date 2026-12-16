import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

function RootStack() {
  const { ready, theme } = useTheme();
  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background }}>
      <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Carregando preferências" />
    </View>;
  }
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }} />;
}

// O Expo Router já fornece o SafeAreaProvider e o contêiner de navegação.
export default function RootLayout() {
  return <ThemeProvider><RootStack /></ThemeProvider>;
}
