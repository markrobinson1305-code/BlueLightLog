import React from "react";
import {
  TextInput,
  View,
  Text,
  Switch,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { signOut, signInAnonymously } from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

export default function SettingsScreen({
  user,
  userName,
  setUserName,
  darkMode,
  setDarkMode,
  theme,
}) {
  const toggleDark = async (v) => {
    setDarkMode(v);
    await AsyncStorage.setItem("darkMode", v.toString());
  };

  const enableCloud = async () => {
    try {
      await signInAnonymously(auth);
      Alert.alert("Cloud Backup Enabled");
    } catch (err) {
      Alert.alert("Cloud error", err?.message || "Unknown error");
    }
  };

  const backupNow = async () => {
    try {
      const shiftsRaw = await AsyncStorage.getItem("shifts");
      const shifts = shiftsRaw ? JSON.parse(shiftsRaw) : [];
      await setDoc(doc(db, "users", auth.currentUser.uid), { shifts });
      Alert.alert("Success", "Backup completed.");
    } catch (err) {
      Alert.alert("Backup failed", err?.message || "Unknown error");
    }
  };

  const restoreFromCloud = async () => {
    try {
      const snap = await getDoc(doc(db, "users", auth.currentUser.uid));
      if (!snap.exists()) {
        Alert.alert("No cloud backup found.");
        return;
      }
      const cloudData = snap.data().shifts || [];
      await AsyncStorage.setItem("shifts", JSON.stringify(cloudData));
      Alert.alert("Success", "Data restored. Reopen History to refresh.");
    } catch (err) {
      Alert.alert("Restore failed", err?.message || "Unknown error");
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      Alert.alert("Logout failed", err?.message || "Unknown error");
    }
  };

  return (
    <View style={[styles.safe, { backgroundColor: theme.background }]}>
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

      {!user ? (
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: theme.button }]}
          onPress={enableCloud}
        >
          <Text style={{ color: theme.text }}>Enable Cloud Backup</Text>
        </TouchableOpacity>
      ) : (
        <>
          <Text style={{ color: theme.subText, marginTop: 14 }}>
            Cloud: Connected
          </Text>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.button }]}
            onPress={backupNow}
          >
            <Text style={{ color: theme.text }}>Backup Now</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.quickBtn }]}
            onPress={restoreFromCloud}
          >
            <Text style={{ color: theme.text }}>Restore From Cloud</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: "#ffdddd" }]}
            onPress={logout}
          >
            <Text style={{ color: "#000" }}>Logout</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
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
  },
});