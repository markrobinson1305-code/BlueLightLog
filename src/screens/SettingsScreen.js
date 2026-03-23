import React, { useEffect, useState } from "react";
import {
  TextInput,
  View,
  Text,
  Switch,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Linking,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as Updates from "expo-updates";

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { doc, setDoc } from "firebase/firestore";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider,
  signOut,
} from "firebase/auth";

import {
  auth,
  db,
  GOOGLE_WEB_CLIENT_ID,
  getResolvedFirebaseUser,
  isRegisteredFirebaseUser,
} from "../firebase";
import {
  fetchShiftsFromCloud,
  upsertShiftsToCloud,
  dedupeShiftsByShiftId,
} from "../../services/shiftService";

let cachedGoogleSignin;
function getGoogleSignin() {
  if (cachedGoogleSignin !== undefined) return cachedGoogleSignin;
  try {
    // Google Sign-In should be optional at runtime; opening Settings should not hard-crash
    // if native module linking/config is missing.
    // eslint-disable-next-line global-require
    const mod = require("@react-native-google-signin/google-signin");
    cachedGoogleSignin = mod?.GoogleSignin ?? mod?.default ?? null;
  } catch (_) {
    cachedGoogleSignin = null;
  }
  return cachedGoogleSignin;
}

function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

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
  const [cloudChecking, setCloudChecking] = useState(false);
  const [signInStep, setSignInStep] = useState("idle");
  const [pendingActionAfterSignIn, setPendingActionAfterSignIn] = useState(null);
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [otaChecking, setOtaChecking] = useState(false);
  const [useCustomMonth, setUseCustomMonth] = useState(monthStartDay !== 1);
  const [customMonthInput, setCustomMonthInput] = useState(() =>
    monthStartDay >= 1 && monthStartDay <= 28 && monthStartDay !== 1
      ? String(monthStartDay)
      : "15"
  );
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom + 80;

  /** Cloud sync needs a real (non-anonymous) Firebase account. */
  const cloudUnlocked = Boolean(user && isRegisteredFirebaseUser(user));

  /** Waits for `auth.currentUser` (required for tokens + Firestore). */
  const resolveSignedInUser = async () => getResolvedFirebaseUser();

  useEffect(() => {
    const GoogleSignin = getGoogleSignin();
    if (!GoogleSignin || !GOOGLE_WEB_CLIENT_ID || GOOGLE_WEB_CLIENT_ID.includes("xxxxxxxxxx")) {
      return;
    }
    try {
      GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    } catch (_) {
      // Ignore: we'll show a clear error when user taps sign-in.
    }
  }, []);

  /** Manual OTA pull — internal APKs use `development` channel; production OTAs won't reach them. */
  const checkForOtaNow = async () => {
    if (__DEV__) {
      Alert.alert(
        "Development mode",
        "OTA updates only apply to release builds from Play / EAS, not Metro __DEV__."
      );
      return;
    }
    if (!Updates.isEnabled) {
      Alert.alert(
        "Updates off",
        "expo-updates is disabled for this install (embedded bundle only)."
      );
      return;
    }
    try {
      setOtaChecking(true);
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
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        Alert.alert("Already on latest", "You're up to date.");
        return;
      }
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch (e) {
      Alert.alert("Update failed", String(e?.message ?? e));
    } finally {
      setOtaChecking(false);
    }
  };

  useEffect(() => {
    if (!user || signInStep !== "signin") return;
    if (pendingActionAfterSignIn === "cloud") {
      setPendingActionAfterSignIn(null);
      setSignInStep("idle");
      Alert.alert("Signed in", "Cloud backup is now connected.");
    } else {
      setSignInStep("idle");
    }
  }, [user, signInStep, pendingActionAfterSignIn]);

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

    const GoogleSignin = getGoogleSignin();
    if (!GoogleSignin) {
      Alert.alert(
        "Not available",
        "Google Sign-In native module is not available. Check linking / setup for @react-native-google-signin/google-signin."
      );
      return;
    }

    const getErrorText = (err) => {
      const code = String(err?.code || "");
      if (code.includes("SIGN_IN_CANCELLED")) return "Sign-in cancelled.";
      if (code.includes("IN_PROGRESS")) return "Sign-in already in progress.";
      if (code.includes("PLAY_SERVICES_NOT_AVAILABLE")) {
        return "Google Play Services is unavailable or out of date on this device.";
      }
      if (code.includes("DEVELOPER_ERROR") || code === "10") {
        return "Google Sign-In configuration error (OAuth/SHA). Reinstall from latest Play build and verify Firebase OAuth setup.";
      }
      return err?.message || "Please try again.";
    };

    setSigningIn(true);
    try {
      // Keep checks bounded so users don't wait indefinitely when Play Services is flaky.
      await withTimeout(
        GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }),
        10000,
        "Timed out while checking Google Play Services."
      );
      const signInResult = await withTimeout(
        GoogleSignin.signIn(),
        20000,
        "Timed out while opening Google Sign-In."
      );
      if (!signInResult?.data) {
        setSigningIn(false);
        return;
      }
      const idToken = signInResult?.data?.idToken || (await GoogleSignin.getTokens())?.idToken;
      if (!idToken) {
        Alert.alert("Google Sign-In failed", "Could not get sign-in token.");
        setSigningIn(false);
        return;
      }
      const credential = GoogleAuthProvider.credential(idToken);
      await signInWithCredential(auth, credential);
    } catch (err) {
      Alert.alert("Google Sign-In failed", getErrorText(err));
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

  /* ========================= */
  /* GENERAL SETTINGS */
  /* ========================= */

  const toggleDark = async (v) => {
    setDarkMode(v);
    await AsyncStorage.setItem("darkMode", v.toString());
  };

  const enableCloud = async () => {
    try {
      // Fast path: if there's clearly no session yet, don't wait up to 20s.
      const current = auth.currentUser;
      if (!current) {
        Alert.alert(
          "Sign in",
          "Sign in with Google or email to use cloud backup."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }

      const u = await resolveSignedInUser();
      if (!u) {
        Alert.alert(
          "Sign in",
          "Sign in with Google or email to use cloud backup."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }
      if (!isRegisteredFirebaseUser(u)) {
        Alert.alert(
          "Sign in required",
          "Anonymous accounts can't sync across devices. Sign in with Google or email."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }

      Alert.alert("Cloud backup", "You're signed in. Use Check, Backup Now, or Restore below.");
    } catch (err) {
      Alert.alert("Cloud error", err?.message || "Unknown error");
    }
  };

  const backupNow = async () => {
    try {
      const u = await resolveSignedInUser();
      if (!u || !isRegisteredFirebaseUser(u)) {
        Alert.alert(
          "Sign in required",
          "To sync between devices, you must sign in with Google or email (anonymous accounts don't sync across devices)."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }

      const shiftsRaw = await AsyncStorage.getItem("shifts");
      const shifts = shiftsRaw ? JSON.parse(shiftsRaw) : [];

      // Store shifts in subcollection (same place realtime sync uses)
      await upsertShiftsToCloud(u.uid, shifts);

      // Optional metadata on user doc (helps debugging / future UX)
      await setDoc(
        doc(db, "users", u.uid),
        { backup: { shiftCount: Array.isArray(shifts) ? shifts.length : 0, updatedAt: new Date().toISOString() } },
        { merge: true }
      );

      Alert.alert("Success", "Backup completed.");
    } catch (err) {
      Alert.alert("Backup failed", err?.message || "Unknown error");
    }
  };

  const restoreFromCloud = async () => {
    try {
      const u = await resolveSignedInUser();
      if (!u || !isRegisteredFirebaseUser(u)) {
        Alert.alert(
          "Sign in required",
          "To sync between devices, you must sign in with Google or email (anonymous accounts don't sync across devices)."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }

      const cloudShifts = await fetchShiftsFromCloud(u.uid);
      const merged = dedupeShiftsByShiftId(cloudShifts);
      if (!merged || merged.length === 0) {
        Alert.alert("No cloud backup found.");
        return;
      }

      await AsyncStorage.setItem("shifts", JSON.stringify(merged));
      if (setShifts) setShifts(merged);

      Alert.alert("Success", "Data restored.");
    } catch (err) {
      Alert.alert("Restore failed", err?.message || "Unknown error");
    }
  };

  const checkCloudData = async () => {
    try {
      const u = await resolveSignedInUser();
      if (!u) {
        Alert.alert("Not signed in", "Please sign in with Google or email.");
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }
      if (!isRegisteredFirebaseUser(u)) {
        Alert.alert(
          "Anonymous account",
          "You are signed in anonymously. This cannot sync across devices. Please sign in with Google or email."
        );
        setPendingActionAfterSignIn("cloud");
        setSignInStep("signin");
        return;
      }

      setCloudChecking(true);
      const cloudShifts = await fetchShiftsFromCloud(u.uid);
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
        `Account: ${u.email || "(no email)"}\nUID: ${u.uid}\nCloud shifts: ${count}${latest ? `\nLatest shift: ${latest.toLocaleDateString()}` : ""}`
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

      {/* Sign in (for cloud backup) */}
      {signInStep === "signin" && (
        <View style={{ marginTop: 15 }}>
          <TouchableOpacity
            style={[styles.button, { backgroundColor: "#888" }]}
            onPress={() => {
              setSignInStep("idle");
              setPendingActionAfterSignIn(null);
            }}
          >
            <Text style={styles.buttonText}>← Back</Text>
          </TouchableOpacity>
          <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 16, fontSize: 16 }]}>
            Sign in with Google or email to sync across devices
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
        </View>
      )}

      {/* CLOUD SECTION */}
      <View style={{ marginTop: 15 }}>
        <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 2 }]}>
          Cloud Backup
        </Text>

        {!user ? (
          <Pressable
            onPress={enableCloud}
            style={({ pressed }) => [
              styles.btn,
              {
                backgroundColor: theme.button,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons
                name="cloud-outline"
                size={16}
                color={theme.text}
                style={{ marginRight: 6 }}
              />
              <Text style={{ color: theme.text }}>Sign in for cloud backup</Text>
            </View>
          </Pressable>
        ) : (
          <>
            <Text style={{ color: theme.subText, marginTop: 0 }}>
              {cloudUnlocked
                ? `Connected (${user?.email || "signed in"})`
                : "Signed in anonymously — sign in with Google or email to sync across devices."}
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
                    backgroundColor: cloudUnlocked ? theme.card : "#cccccc",
                    opacity: pressed ? 0.85 : cloudUnlocked ? 1 : 0.55,
                    borderWidth: 1,
                    borderColor: theme.inputBorder,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-outline"
                    size={16}
                    color={cloudUnlocked ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: cloudUnlocked ? theme.text : "#555" }} numberOfLines={1}>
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
                    backgroundColor: cloudUnlocked ? theme.button : "#cccccc",
                    opacity: pressed ? 0.85 : cloudUnlocked ? 1 : 0.55,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-upload-outline"
                    size={16}
                    color={cloudUnlocked ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: cloudUnlocked ? theme.text : "#555" }} numberOfLines={1}>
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
                    backgroundColor: cloudUnlocked ? theme.quickBtn : "#cccccc",
                    opacity: pressed ? 0.85 : cloudUnlocked ? 1 : 0.55,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons
                    name="cloud-download-outline"
                    size={16}
                    color={cloudUnlocked ? theme.text : "#555"}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ color: cloudUnlocked ? theme.text : "#555" }} numberOfLines={1}>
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
        <Text style={{ color: theme.subText, fontSize: 13, marginBottom: 12 }}>
          Version {Constants.expoConfig?.version ?? "—"}
        </Text>
        <TouchableOpacity
          style={{ marginBottom: 16, paddingVertical: 8 }}
          onPress={checkForOtaNow}
          disabled={otaChecking}
        >
          <Text style={{ color: theme.button, fontSize: 14, fontWeight: "600" }}>
            {otaChecking ? "Checking for update…" : "Check for updates"}
          </Text>
        </TouchableOpacity>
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