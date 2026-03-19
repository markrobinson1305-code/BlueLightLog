import React, { useContext, useEffect, useState } from "react";
import {
  TextInput,
  View,
  Text,
  Switch,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Pressable,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Linking,
} from "react-native";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { doc, setDoc, getDoc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider,
  signOut,
} from "firebase/auth";
import { GoogleSignin } from "@react-native-google-signin/google-signin";

import { auth, db, functions, GOOGLE_WEB_CLIENT_ID } from "../firebase";
import { BILLING_ENABLED } from "../config/billing";
import { PremiumContext } from "../context/PremiumContext";
import { fetchShiftsFromCloud, upsertShiftsToCloud } from "../../services/shiftService";

let cachedIapModule;
function getIapModule() {
  if (cachedIapModule !== undefined) return cachedIapModule;
  try {
    // Keep IAP optional at runtime; missing native Nitro module should not crash app boot.
    // eslint-disable-next-line global-require
    cachedIapModule = require("react-native-iap");
  } catch (_) {
    cachedIapModule = null;
  }
  return cachedIapModule;
}

const subscriptionIds = ["premium_monthly", "premuim_yearly"];
const oneTimeIds = ["pro_bldu"];

function fakeStartFinishForHours(hours, index) {
  const h = hours;
  const variant = index % 3;
  if (h === 8) {
    if (variant === 0) return { startTime: "07:00", finishTime: "15:00" };
    if (variant === 1) return { startTime: "09:00", finishTime: "18:00" };
    return { startTime: "08:00", finishTime: "16:30" };
  }
  if (h === 10) {
    if (variant === 0) return { startTime: "08:00", finishTime: "18:00" };
    if (variant === 1) return { startTime: "07:00", finishTime: "18:00" };
    return { startTime: "09:00", finishTime: "19:30" };
  }
  if (h === 12) {
    if (variant === 0) return { startTime: "07:00", finishTime: "19:00" };
    if (variant === 1) return { startTime: "07:00", finishTime: "20:00" };
    return { startTime: "08:00", finishTime: "20:30" };
  }
  return { startTime: "09:00", finishTime: "17:00" };
}

function generateSampleShifts() {
  const crewmates = ["Jay", "Sam", "Alex", "Morgan", "Casey", "Riley", "Jordan", "Taylor"];
  const notesOptions = ["", "Night shift", "Covered for Smith", "Training", "Overtime", "Back from leave"];
  const codes = ["A1", "B2", "X", "MB1"];
  const shifts = [];
  let count = 0;
  for (let daysAgo = 0; count < 40 && daysAgo < 120; daysAgo++) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(0, 0, 0, 0);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const hours = [8, 10, 12][count % 3];
    const hasOff = count % 5 === 1;
    const hasLate = count % 7 === 2;
    const hasMissed = count % 6 === 3;
    const hasLateFinish = count % 4 === 0;
    const { startTime, finishTime } = fakeStartFinishForHours(hours, count);
    const shift = {
      id: `seed-${d.getTime()}-${count}`,
      hours: String(hours),
      crewmate: crewmates[count % crewmates.length],
      notes: notesOptions[count % notesOptions.length],
      date: d.toISOString(),
      offStationMealBreak: hasOff,
      lateMealBreak: hasLate,
      missedMealBreak: hasMissed,
      lateFinish: hasLateFinish,
      offStationMealBreakCode: hasOff ? codes[count % codes.length] : undefined,
      lateMealBreakCode: hasLate ? codes[(count + 1) % codes.length] : undefined,
      missedMealBreakCode: hasMissed ? codes[(count + 2) % codes.length] : undefined,
    };
    if (hasLateFinish) {
      shift.startTime = startTime;
      shift.finishTime = finishTime;
    }
    shifts.push(shift);
    count++;
  }
  return shifts.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export default function SettingsScreen({
  user,
  userName,
  setUserName,
  darkMode,
  setDarkMode,
  theme,
  setShifts,
  monthStartDay = 1,
  setMonthStartDay,
}) {
  const { isPremium, activatePremium, clearPremium, togglePremiumDev } = useContext(PremiumContext);
  const iap = getIapModule();
  const iapAvailable = Boolean(iap);

  const [subscriptions, setSubscriptions] = useState([]);
  const [products, setProducts] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [cloudChecking, setCloudChecking] = useState(false);
  const [loadingBilling, setLoadingBilling] = useState(true);
  const [upgradeStep, setUpgradeStep] = useState("idle");
  const [pendingActionAfterSignIn, setPendingActionAfterSignIn] = useState(null);
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [useCustomMonth, setUseCustomMonth] = useState(monthStartDay !== 1);
  const [customMonthInput, setCustomMonthInput] = useState(() =>
    monthStartDay >= 1 && monthStartDay <= 28 && monthStartDay !== 1
      ? String(monthStartDay)
      : "15"
  );
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom + 80;

  /* ========================= */
  /* BILLING INIT */
  /* ========================= */

  useEffect(() => {
    if (!BILLING_ENABLED || !iapAvailable) {
      setLoadingBilling(false);
      return;
    }

    const init = async () => {
      try {
        // Skip billing API in dev to avoid "Failed to query product" (products not available for debug builds)
        if (__DEV__) {
          setLoadingBilling(false);
          return;
        }

        await iap.initConnection();

        // react-native-iap v14: use fetchProducts with type 'subs' | 'in-app'
        const [subs, iaps] = await Promise.all([
          iap.fetchProducts({ skus: subscriptionIds, type: "subs" }),
          iap.fetchProducts({ skus: oneTimeIds, type: "in-app" }),
        ]);

        const subList = Array.isArray(subs) ? subs : [];
        const iapList = Array.isArray(iaps) ? iaps : [];
        if (subList.length === 0 && iapList.length === 0) {
          console.warn(
            "No products returned. Check: product IDs in Play Console match exactly, app is from a testing track, and license testers are added."
          );
        }
        setSubscriptions(subList);
        setProducts(iapList);

        // Try to silently restore any existing purchases so users
        // who already bought Premium are recognised automatically.
        try {
          const available = await iap.getAvailablePurchases();
          if (available?.length) {
            if (!auth.currentUser) {
              await signInAnonymously(auth);
            }
            // Force fresh token so Cloud Function receives auth (fixes "User must be logged in")
            await auth.currentUser.getIdToken(true);

            const validatePurchase = httpsCallable(functions, "validatePurchase");
            for (const purchase of available) {
              const token = purchase.purchaseToken ?? purchase.transactionId;
              const productId = purchase.productId ?? purchase.id;
              if (token && productId) {
                await validatePurchase({
                  purchaseToken: token,
                  productId,
                  uid: auth.currentUser ? auth.currentUser.uid : undefined,
                });
              }
            }

            await activatePremium();
          }
        } catch (restoreErr) {
          console.warn(
            "Silent purchase restore failed:",
            restoreErr?.message ?? restoreErr
          );
        }
      } catch (err) {
        console.warn("Billing init error:", err?.message ?? err);
      } finally {
        setLoadingBilling(false);
      }
    };

    init();

    const purchaseUpdate = iap.purchaseUpdatedListener(async (purchase) => {
      try {
        setProcessing(true);

        // Cloud Function requires auth; ensure user is signed in before validating
        if (!auth.currentUser) {
          await signInAnonymously(auth);
        }
        // Force fresh token so Cloud Function receives auth (fixes "User must be logged in")
        await auth.currentUser.getIdToken(true);

        const validatePurchase = httpsCallable(functions, "validatePurchase");

        await validatePurchase({
          purchaseToken: purchase.purchaseToken,
          productId: purchase.productId,
          uid: auth.currentUser ? auth.currentUser.uid : undefined,
        });

        await iap.finishTransaction({
          purchase,
          isConsumable: false,
        });

        await activatePremium();
        Alert.alert("Success", "Premium unlocked!");
      } catch (err) {
        console.warn("Purchase validation error:", err);
        const msg =
          err?.message ||
          (typeof err === "string" ? err : JSON.stringify(err));
        Alert.alert("Purchase Failed", msg || "Please try again.");
      } finally {
        setProcessing(false);
      }
    });

    const purchaseError = iap.purchaseErrorListener(() => {
      setProcessing(false);
    });

    return () => {
      purchaseUpdate.remove();
      purchaseError.remove();
      iap.endConnection();
    };
  }, [iap, iapAvailable]);

  // After sign-in: run pending action (upgrade/restore) or just return to idle
  useEffect(() => {
    if (!user || upgradeStep !== "signin") return;
    if (pendingActionAfterSignIn) {
      const action = pendingActionAfterSignIn;
      setPendingActionAfterSignIn(null);
      if (action === "upgrade") setUpgradeStep("choice");
      else if (action === "restore") restorePurchases().finally(() => setUpgradeStep("idle"));
      else if (action === "cloud") {
        setUpgradeStep("idle");
        Alert.alert("Signed in", "Cloud backup is now connected.");
      }
    } else {
      setUpgradeStep("idle");
    }
  }, [user, upgradeStep, pendingActionAfterSignIn]);

  const buySubscription = async (sku) => {
    try {
      if (!BILLING_ENABLED || !iapAvailable) {
        Alert.alert(
          "Coming soon",
          "Premium subscriptions are not available yet."
        );
        return;
      }
      setProcessing(true);
      await iap.requestPurchase({
        request: { android: { skus: [sku] } },
        type: "subs",
      });
    } catch (e) {
      console.warn("Subscription purchase error:", e);
      Alert.alert(
        "Subscription failed",
        e?.message ?? "An error occurred while starting the subscription."
      );
      setProcessing(false);
    }
  };

  const buyLifetime = async () => {
    try {
      if (!BILLING_ENABLED || !iapAvailable) {
        Alert.alert(
          "Coming soon",
          "Premium upgrades are not available yet."
        );
        return;
      }
      setProcessing(true);
      await iap.requestPurchase({
        request: { android: { skus: ["pro_bldu"] } },
        type: "in-app",
      });
    } catch (e) {
      console.warn("Lifetime purchase error:", e?.message ?? e);
      setProcessing(false);
    }
  };

  const handleSignIn = async () => {
    const email = signInEmail.trim();
    const password = signInPassword;
    if (!email || !password) {
      Alert.alert("Missing fields", "Enter email and password.");
      return;
    }
    setSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      Alert.alert("Sign in failed", err?.message ?? "Please check your email and password.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!GOOGLE_WEB_CLIENT_ID || GOOGLE_WEB_CLIENT_ID.includes("xxxxxxxxxx")) {
      Alert.alert(
        "Not configured",
        "Google Sign-In needs a Web Client ID. Add it in src/firebase.js (from Firebase Console → Authentication → Google)."
      );
      return;
    }
    setSigningIn(true);
    try {
      GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
      await GoogleSignin.hasPlayServices();
      const signInResult = await GoogleSignin.signIn();
      if (!signInResult?.data) {
        setSigningIn(false);
        return;
      }
      const { idToken } = await GoogleSignin.getTokens();
      if (!idToken) {
        Alert.alert("Google Sign-In failed", "Could not get sign-in token.");
        setSigningIn(false);
        return;
      }
      const credential = GoogleAuthProvider.credential(idToken);
      await signInWithCredential(auth, credential);
    } catch (err) {
      Alert.alert("Google Sign-In failed", err?.message ?? "Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateAccount = async () => {
    const email = signInEmail.trim();
    const password = signInPassword;
    if (!email || !password) {
      Alert.alert("Missing fields", "Enter email and password.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Weak password", "Use at least 6 characters.");
      return;
    }
    setSigningIn(true);
    try {
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (err) {
      Alert.alert("Create account failed", err?.message ?? "Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const restorePurchases = async () => {
    try {
      if (!BILLING_ENABLED || !iapAvailable) {
        Alert.alert(
          "Coming soon",
          "Restore will be available when Premium launches."
        );
        return;
      }
      setProcessing(true);

      // Ensure we have a Firebase user for validatePurchase (Cloud Function requires auth)
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
      // Force fresh token so Cloud Function receives auth (fixes "User must be logged in")
      await auth.currentUser.getIdToken(true);

      const available = await iap.getAvailablePurchases();
      if (!available?.length) {
        Alert.alert("No purchases found", "No previous purchases to restore.");
        return;
      }

      const validatePurchase = httpsCallable(functions, "validatePurchase");
      for (const purchase of available) {
        const token = purchase.purchaseToken ?? purchase.transactionId;
        const productId = purchase.productId ?? purchase.id;
        if (token && productId) {
          await validatePurchase({
            purchaseToken: token,
            productId,
            uid: auth.currentUser ? auth.currentUser.uid : undefined,
          });
        }
      }

      await activatePremium();
      Alert.alert("Restored", "Your premium access has been restored.");
    } catch (err) {
      Alert.alert("Restore failed", err?.message ?? "Please try again.");
    } finally {
      setProcessing(false);
    }
  };

  /* ========================= */
  /* GENERAL SETTINGS */
  /* ========================= */

  const toggleDark = async (v) => {
    setDarkMode(v);
    await AsyncStorage.setItem("darkMode", v.toString());
  };

  const enableCloud = async () => {
    if (!isPremium) {
      Alert.alert("Premium Required", "Premium required, please upgrade to use this feature.");
      return;
    }

    try {
      // Cross-device backup/restore requires a real account (Google / email).
      if (!auth.currentUser || auth.currentUser?.isAnonymous) {
        Alert.alert(
          "Sign in required",
          "To sync between devices, you must sign in with Google or email (anonymous accounts don't sync across devices)."
        );
        setPendingActionAfterSignIn("cloud");
        setUpgradeStep("signin");
        return;
      }

      Alert.alert("Cloud Backup Enabled", "Connected");
    } catch (err) {
      Alert.alert("Cloud error", err?.message || "Unknown error");
    }
  };

  const backupNow = async () => {
    if (!isPremium) {
      Alert.alert("Premium Required", "Premium required, please upgrade to use this feature.");
      return;
    }

    try {
      if (!auth.currentUser || auth.currentUser?.isAnonymous) {
        Alert.alert(
          "Sign in required",
          "To sync between devices, you must sign in with Google or email (anonymous accounts don't sync across devices)."
        );
        setPendingActionAfterSignIn("cloud");
        setUpgradeStep("signin");
        return;
      }

      const shiftsRaw = await AsyncStorage.getItem("shifts");
      const shifts = shiftsRaw ? JSON.parse(shiftsRaw) : [];

      // Store shifts in subcollection (same place realtime sync uses)
      await upsertShiftsToCloud(auth.currentUser.uid, shifts);

      // Optional metadata on user doc (helps debugging / future UX)
      await setDoc(
        doc(db, "users", auth.currentUser.uid),
        { backup: { shiftCount: Array.isArray(shifts) ? shifts.length : 0, updatedAt: new Date().toISOString() } },
        { merge: true }
      );

      Alert.alert("Success", "Backup completed.");
    } catch (err) {
      Alert.alert("Backup failed", err?.message || "Unknown error");
    }
  };

  const restoreFromCloud = async () => {
    if (!isPremium) {
      Alert.alert("Premium Required", "Premium required, please upgrade to use this feature.");
      return;
    }

    try {
      if (!auth.currentUser || auth.currentUser?.isAnonymous) {
        Alert.alert(
          "Sign in required",
          "To sync between devices, you must sign in with Google or email (anonymous accounts don't sync across devices)."
        );
        setPendingActionAfterSignIn("cloud");
        setUpgradeStep("signin");
        return;
      }

      const cloudShifts = await fetchShiftsFromCloud(auth.currentUser.uid);
      if (!cloudShifts || cloudShifts.length === 0) {
        Alert.alert("No cloud backup found.");
        return;
      }

      await AsyncStorage.setItem(
        "shifts",
        JSON.stringify(cloudShifts)
      );
      if (setShifts) setShifts(cloudShifts);

      Alert.alert("Success", "Data restored.");
    } catch (err) {
      Alert.alert("Restore failed", err?.message || "Unknown error");
    }
  };

  const checkCloudData = async () => {
    if (!isPremium) {
      Alert.alert("Premium Required", "Premium required, please upgrade to use this feature.");
      return;
    }

    try {
      if (!auth.currentUser) {
        Alert.alert("Not signed in", "Please sign in with Google or email.");
        setPendingActionAfterSignIn("cloud");
        setUpgradeStep("signin");
        return;
      }
      if (auth.currentUser?.isAnonymous) {
        Alert.alert(
          "Anonymous account",
          "You are signed in anonymously. This cannot sync across devices. Please sign in with Google or email."
        );
        setPendingActionAfterSignIn("cloud");
        setUpgradeStep("signin");
        return;
      }

      setCloudChecking(true);
      const cloudShifts = await fetchShiftsFromCloud(auth.currentUser.uid);
      const count = cloudShifts?.length ?? 0;
      const latest =
        count > 0
          ? cloudShifts
              .map((s) => s?.date)
              .filter(Boolean)
              .map((d) => new Date(d))
              .filter((d) => !Number.isNaN(d.getTime()))
              .sort((a, b) => b - a)[0]
          : null;

      Alert.alert(
        "Cloud check",
        `Account: ${auth.currentUser.email || "(no email)"}\nUID: ${auth.currentUser.uid}\nCloud shifts: ${count}${latest ? `\nLatest shift: ${latest.toLocaleDateString()}` : ""}`
      );
    } catch (err) {
      Alert.alert("Cloud check failed", err?.message || "Unknown error");
    } finally {
      setCloudChecking(false);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
      await clearPremium();
    } catch (err) {
      Alert.alert("Logout failed", err?.message || "Unknown error");
    }
  };

  /* ========================= */
  /* UI */
  /* ========================= */

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={80}
    >
      <ScrollView
        style={[styles.safe, { backgroundColor: theme.background }]}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
        keyboardShouldPersistTaps="handled"
      >
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
            color: theme.text,
          },
        ]}
        placeholder="Your name"
        placeholderTextColor={theme.subText}
        value={userName}
        onChangeText={async (v) => {
          setUserName(v);
          await AsyncStorage.setItem("userName", v);
        }}
      />

      <View style={styles.row}>
        <Text style={{ color: theme.text }}>Dark Mode</Text>
        <Switch value={darkMode} onValueChange={toggleDark} />
      </View>

      {/* STATS: Month start */}
      <View style={{ marginTop: 24 }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Stats
        </Text>
        <Text style={{ color: theme.subText, marginBottom: 8 }}>
          Month starts on (for "This month")
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <TouchableOpacity
            onPress={async () => {
              setUseCustomMonth(false);
              setMonthStartDay(1);
              await AsyncStorage.setItem("monthStartDay", "1");
            }}
            style={[
              styles.chip,
              {
                backgroundColor: !useCustomMonth ? theme.button : theme.card,
                borderColor: theme.inputBorder,
              },
            ]}
          >
            <Text style={{ color: theme.text, fontSize: 14 }}>1st</Text>
          </TouchableOpacity>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TouchableOpacity
              onPress={async () => {
                const day = monthStartDay >= 1 && monthStartDay <= 28 ? monthStartDay : 15;
                setUseCustomMonth(true);
                setCustomMonthInput(String(day));
                setMonthStartDay(day);
                await AsyncStorage.setItem("monthStartDay", String(day));
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: useCustomMonth ? theme.button : theme.card,
                  borderColor: theme.inputBorder,
                },
              ]}
            >
              <Text style={{ color: theme.text, fontSize: 14 }}>Custom</Text>
            </TouchableOpacity>
            {useCustomMonth && (
              <TextInput
                style={[
                  styles.chip,
                  styles.chipInput,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.inputBorder,
                    color: theme.text,
                  },
                ]}
                placeholder="Day"
                placeholderTextColor={theme.subText}
                keyboardType="number-pad"
                maxLength={2}
                value={customMonthInput}
                onChangeText={(t) => {
                  const cleaned = t.replace(/\D/g, "").slice(0, 2);
                  setCustomMonthInput(cleaned);
                }}
                onBlur={async () => {
                  let n = parseInt(customMonthInput, 10);
                  if (Number.isNaN(n) || n < 1) n = 15;
                  if (n > 28) n = 28;
                  setMonthStartDay(n);
                  setCustomMonthInput(String(n));
                  await AsyncStorage.setItem("monthStartDay", String(n));
                }}
              />
            )}
          </View>
        </View>
      </View>

      {/* PREMIUM SECTION */}
      <View style={{ marginTop: 15 }}>
        {isPremium ? null : !BILLING_ENABLED ? (
          <Text style={{ color: theme.subText, marginTop: 10 }}>
            Premium features are coming soon.
          </Text>
        ) : loadingBilling ? (
          <ActivityIndicator style={{ marginTop: 15 }} />
        ) : upgradeStep === "idle" ? (
          <>
            {!user && (
              <TouchableOpacity
                style={[styles.button, { backgroundColor: "#666" }]}
                onPress={() => {
                  setPendingActionAfterSignIn(null);
                  setUpgradeStep("signin");
                }}
                disabled={processing}
              >
                <Text style={styles.buttonText}>Sign in (or create account)</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.button, { marginTop: 12 }]}
              onPress={() => {
                if (user) setUpgradeStep("choice");
                else {
                  setPendingActionAfterSignIn("upgrade");
                  setUpgradeStep("signin");
                }
              }}
              disabled={processing}
            >
              <Text style={styles.buttonText}>Upgrade</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#555", marginTop: 12 }]}
              onPress={restorePurchases}
              disabled={processing}
            >
              <Text style={styles.buttonText}>Restore purchases</Text>
            </TouchableOpacity>
          </>
        ) : upgradeStep === "signin" ? (
          <>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#888" }]}
              onPress={() => {
                setUpgradeStep("idle");
                setPendingActionAfterSignIn(null);
              }}
            >
              <Text style={styles.buttonText}>← Back</Text>
            </TouchableOpacity>
            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 16, fontSize: 16 }]}>
              {pendingActionAfterSignIn
                ? "Sign in to upgrade or restore purchases"
                : "Sign in or create an account"}
            </Text>
            {GOOGLE_WEB_CLIENT_ID && !GOOGLE_WEB_CLIENT_ID.includes("xxxxxxxxxx") && (
              <TouchableOpacity
                style={[styles.button, { backgroundColor: "#4285F4", marginTop: 12 }]}
                onPress={handleGoogleSignIn}
                disabled={signingIn}
              >
                <Text style={styles.buttonText}>Sign in with Google</Text>
              </TouchableOpacity>
            )}
            <Text style={{ color: theme.subText, marginTop: 12, textAlign: "center" }}>
              — or use email —
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  marginTop: 12,
                },
              ]}
              placeholder="Email"
              placeholderTextColor={theme.subText}
              value={signInEmail}
              onChangeText={setSignInEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              editable={!signingIn}
            />
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
              placeholder="Password"
              placeholderTextColor={theme.subText}
              value={signInPassword}
              onChangeText={setSignInPassword}
              secureTextEntry
              editable={!signingIn}
            />
            <TouchableOpacity
              style={[styles.button, { marginTop: 12 }]}
              onPress={handleSignIn}
              disabled={signingIn}
            >
              <Text style={styles.buttonText}>
                {signingIn ? "Signing in…" : "Sign in"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#2E7D32", marginTop: 10 }]}
              onPress={handleCreateAccount}
              disabled={signingIn}
            >
              <Text style={styles.buttonText}>Create account</Text>
            </TouchableOpacity>
          </>
        ) : upgradeStep === "choice" ? (
          <>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#888" }]}
              onPress={() => setUpgradeStep("idle")}
            >
              <Text style={styles.buttonText}>← Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, { marginTop: 10 }]}
              onPress={() => setUpgradeStep("subs")}
              disabled={processing}
            >
              <Text style={styles.buttonText}>Subscriptions (monthly or yearly)</Text>
            </TouchableOpacity>
            {products.map((prod) => (
              <TouchableOpacity
                key={prod.id ?? prod.productId}
                style={[styles.button, { backgroundColor: "#2E7D32", marginTop: 10 }]}
                onPress={buyLifetime}
                disabled={processing}
              >
                <Text style={styles.buttonText}>
                  {prod.title} – {prod.displayPrice ?? prod.localizedPrice}
                </Text>
              </TouchableOpacity>
            ))}
          </>
        ) : (
          <>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#888" }]}
              onPress={() => setUpgradeStep("choice")}
            >
              <Text style={styles.buttonText}>← Back</Text>
            </TouchableOpacity>
            {subscriptions.map((sub) => {
              const sku = sub.id ?? sub.productId;
              let label = sub.title;
              if (sku === "premium_monthly") label = "Monthly subscription";
              else if (sku === "premuim_yearly") label = "Yearly subscription";
              return (
                <TouchableOpacity
                  key={sku}
                  style={[styles.button, { marginTop: 10 }]}
                  onPress={() => buySubscription(sku)}
                  disabled={processing}
                >
                  <Text style={styles.buttonText}>
                    {label} – {sub.displayPrice ?? sub.localizedPrice}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[styles.button, { backgroundColor: "#555", marginTop: 12 }]}
              onPress={restorePurchases}
              disabled={processing}
            >
              <Text style={styles.buttonText}>Restore purchases</Text>
            </TouchableOpacity>
          </>
        )}

        {processing && (
          <Text style={{ marginTop: 10, color: theme.text }}>
            Processing...
          </Text>
        )}
      </View>

      {/* CLOUD SECTION */}
      <View style={{ marginTop: 15 }}>
        <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 2 }]}>
          Cloud Backup
        </Text>

        {!BILLING_ENABLED ? (
          <Text style={{ color: theme.subText, marginTop: 10 }}>
            Cloud backup will be available when Premium launches.
          </Text>
        ) : !user ? (
          <Pressable
            onPress={enableCloud}
            style={({ pressed }) => [
              styles.btn,
              {
                backgroundColor: isPremium ? theme.button : "#cccccc",
                opacity: pressed ? 0.85 : isPremium ? 1 : 0.6,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {!isPremium && (
                <Ionicons
                  name="lock-closed"
                  size={16}
                  color="#555"
                  style={{ marginRight: 6 }}
                />
              )}
              <Text style={{ color: isPremium ? theme.text : "#555" }}>
                Enable Cloud Backup
              </Text>
            </View>
          </Pressable>
        ) : (
          <>
            <Text style={{ color: theme.subText, marginTop: 0 }}>
              {isPremium
                ? `Connected (${user?.email ? user.email : user?.isAnonymous ? "Anonymous" : "Unknown"})`
                : "Signed in – upgrade to use cloud backup."}
            </Text>

            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 12 }}>
              <Pressable
                onPress={checkCloudData}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    flexBasis: "48%",
                    width: "48%",
                    marginTop: 0,
                    padding: 14,
                    minHeight: 56,
                    justifyContent: "center",
                    backgroundColor: isPremium ? theme.card : "#cccccc",
                    opacity: pressed ? 0.85 : isPremium ? 1 : 0.6,
                    borderWidth: 1,
                    borderColor: theme.inputBorder,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-outline"
                    size={16}
                    color={isPremium ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: isPremium ? theme.text : "#555" }} numberOfLines={1}>
                    {cloudChecking ? "Checking…" : "Check"}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={backupNow}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    flexBasis: "48%",
                    width: "48%",
                    marginTop: 0,
                    padding: 14,
                    minHeight: 56,
                    justifyContent: "center",
                    backgroundColor: isPremium ? theme.button : "#cccccc",
                    opacity: pressed ? 0.85 : isPremium ? 1 : 0.6,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-upload-outline"
                    size={16}
                    color={isPremium ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: isPremium ? theme.text : "#555" }} numberOfLines={1}>
                    Backup Now
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={restoreFromCloud}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    flexBasis: "48%",
                    width: "48%",
                    marginTop: 0,
                    padding: 14,
                    minHeight: 56,
                    justifyContent: "center",
                    backgroundColor: isPremium ? theme.quickBtn : "#cccccc",
                    opacity: pressed ? 0.85 : isPremium ? 1 : 0.6,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-download-outline"
                    size={16}
                    color={isPremium ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: isPremium ? theme.text : "#555" }} numberOfLines={1}>
                    Restore
                  </Text>
                </View>
              </Pressable>

              <TouchableOpacity
                style={[
                  styles.btn,
                  {
                    backgroundColor: "#ffdddd",
                    flexBasis: "48%",
                    width: "48%",
                    marginTop: 0,
                    padding: 14,
                    minHeight: 56,
                    justifyContent: "center",
                  },
                ]}
                onPress={logout}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="log-out-outline"
                    size={16}
                    color="#000"
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: "#000" }} numberOfLines={1}>
                    Logout
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* DEV-ONLY CONTROLS (hidden in production builds) */}
      {__DEV__ && (
        <>
          {/* DEV TOGGLE: allow manually enabling/disabling Premium for testing */}
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: "#ffc7a7" }]}
            onPress={togglePremiumDev}
          >
            <Text style={{ color: "#000" }}>
              {isPremium ? "Disable Premium (DEV)" : "Enable Premium (DEV)"}
            </Text>
          </TouchableOpacity>

          {/* Load sample shift data for testing */}
          {setShifts && (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: "#c7e0ff", marginTop: 12 }]}
              onPress={async () => {
                const sample = generateSampleShifts();
                setShifts(sample);
                await AsyncStorage.setItem("shifts", JSON.stringify(sample));
                Alert.alert(
                  "Done",
                  `Loaded ${sample.length} sample shifts. Check History and Stats.`
                );
              }}
            >
              <Text style={{ color: "#000" }}>Load sample data</Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* About - at bottom of settings */}
      <View
        style={{
          marginTop: 32,
          marginBottom: 20,
          alignItems: "center",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "center",
            gap: 25,
            alignSelf: "center",
            width: "100%",
            maxWidth: 280,
          }}
        >
          <TouchableOpacity
            style={[
              styles.btn,
              {
                flex: 1,
                backgroundColor: "#F59E0B",
                flexDirection: "row",
                justifyContent: "center",
                alignItems: "center",
                gap: 8,
                marginTop: 0,
              },
            ]}
            onPress={() =>
              Linking.openURL(
                "https://play.google.com/store/apps/details?id=com.m3rk14.bluelightdutylog"
              )
            }
          >
            <Ionicons name="star" size={20} color="#1F2937" />
            <Text style={{ color: "#1F2937", fontWeight: "600" }}>Rate</Text>
            <Ionicons name="star" size={20} color="#1F2937" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.btn,
              {
                flex: 1,
                backgroundColor: "#c374d193",
                flexDirection: "row",
                justifyContent: "center",
                alignItems: "center",
                gap: 8,
                marginTop: 0,
              },
            ]}
            onPress={() =>
              Linking.openURL(
                "mailto:sentinelforge.dev@gmail.com?subject=Blue%20Light%20Duty%20Log%20Feedback"
              )
            }
          >
            <Ionicons name="mail-outline" size={20} color={theme.text} />
            <Text style={{ color: theme.text, fontWeight: "600" }}>
              Contact
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 20,
  },
  btn: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 15,
    backgroundColor: "#ddd",
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 10,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipInput: {
    minWidth: 48,
    textAlign: "center",
  },
  button: {
    backgroundColor: "#1565C0",
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: 10,
    alignItems: "center",
  },
  buttonText: {
    color: "#fff",
    fontWeight: "bold",
  },
});