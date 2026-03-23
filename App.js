import React, { Suspense, lazy, Component, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Updates from "expo-updates";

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

/** Remove legacy premium flag from storage (app is now fully free). */
function useRemoveLegacyPremiumFlag() {
  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.removeItem("isPremium");
      } catch (_) {
        /* ignore */
      }
    })();
  }, []);
}

/** If an EAS Update exists, fetch and reload so production builds actually run new JS. */
function useOtaReloadIfAvailable() {
  useEffect(() => {
    if (__DEV__) return;
    let cancelled = false;
    (async () => {
      try {
        if (!Updates.isEnabled) return;
        // Bare / older Android builds may not embed `expo-channel-name`; then no EAS channel
        // matches and OTA always looks "stuck". Default to production when channel is missing.
        try {
          if (
            Updates.channel == null &&
            typeof Updates.setUpdateRequestHeadersOverride === "function"
          ) {
            Updates.setUpdateRequestHeadersOverride({
              "expo-channel-name": "production",
            });
          }
        } catch (_) {
          /* ignore */
        }
        // Brief delay helps first-launch network / expo-updates init on some devices.
        await new Promise((r) => setTimeout(r, 400));
        if (cancelled) return;
        let check = await Updates.checkForUpdateAsync();
        if (cancelled || !check.isAvailable) {
          // Retry once — cold start + slow network often misses the first check.
          await new Promise((r) => setTimeout(r, 2500));
          if (cancelled) return;
          check = await Updates.checkForUpdateAsync();
        }
        if (cancelled || !check.isAvailable) return;
        await Updates.fetchUpdateAsync();
        if (!cancelled) await Updates.reloadAsync();
      } catch (e) {
        console.warn("expo-updates:", e?.message ?? e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
}

export default function App() {
  useRemoveLegacyPremiumFlag();
  useOtaReloadIfAvailable();
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <RootNavigator />
          </GestureHandlerRootView>
        </Suspense>
      </AppErrorBoundary>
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