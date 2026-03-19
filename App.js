import React, { Suspense, lazy, Component } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { PremiumProvider } from "./src/context/PremiumContext";

// Defer loading Firebase + navigator until after first paint (helps isolate splash crash)
const RootNavigator = lazy(() => import("./src/Navigation/RootNavigator"));

class AppErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <View style={styles.errorRoot}>
          <Text style={styles.errorTitle}>Startup error</Text>
          <ScrollView style={styles.errorScroll}>
            <Text style={styles.errorText}>{String(this.state.error?.message)}</Text>
            <Text style={styles.errorStack}>{String(this.state.error?.stack)}</Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

// Log uncaught errors so we can see splash-screen crashes in Metro
if (typeof global.ErrorUtils !== "undefined") {
  const original = global.ErrorUtils.getGlobalHandler();
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error("App error:", isFatal ? "FATAL" : "non-fatal", error?.message, error?.stack);
    if (original) original(error, isFatal);
  });
}

function LoadingFallback() {
  return (
    <View style={styles.fallback}>
      <Text style={styles.fallbackText}>Loading…</Text>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <PremiumProvider>
        <AppErrorBoundary>
          <Suspense fallback={<LoadingFallback />}>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <RootNavigator />
            </GestureHandlerRootView>
          </Suspense>
        </AppErrorBoundary>
      </PremiumProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1a237e",
  },
  fallbackText: {
    color: "#fff",
    fontSize: 18,
  },
  errorRoot: {
    flex: 1,
    backgroundColor: "#1a237e",
    padding: 16,
  },
  errorTitle: {
    color: "#ff6b6b",
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 8,
  },
  errorScroll: { flex: 1 },
  errorText: { color: "#fff", fontSize: 14, marginBottom: 12 },
  errorStack: { color: "#aaa", fontSize: 11 },
});