import React, { useEffect, useState } from "react";
import { View, AppState } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import mobileAds from "react-native-google-mobile-ads";

import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, doc, setDoc } from "firebase/firestore";
import { auth, db, isRegisteredFirebaseUser } from "../firebase";

import HomeScreen from "../screens/HomeScreen";
import HistoryScreen from "../screens/HistoryScreen";
import StatsScreen from "../screens/StatsScreen";
import SettingsScreen from "../screens/SettingsScreen";
import AdBanner from "../components/AdBanner";

import { lightTheme, darkTheme } from "../utils/theme";

import { processQueue } from "../../services/syncService";
import {
  addShiftToCloud,
  upsertShiftsToCloud,
  dedupeShiftsByShiftId,
} from "../../services/shiftService";
import { sortShiftsByDateNewestFirst } from "../utils/helpers";

const Tab = createBottomTabNavigator();

export default function RootNavigator() {
  const [shifts, setShifts] = useState([]);
  const [userName, setUserName] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState(null);
  const [monthStartDay, setMonthStartDay] = useState(1);

  useEffect(() => {
    mobileAds()
      .initialize()
      .catch(() => {});
  }, []);

  // Setter that always sorts by date (newest first) and persists
  const setShiftsSorted = (next) => {
    const arr = typeof next === "function" ? next(shifts) : next;
    const sorted = sortShiftsByDateNewestFirst(Array.isArray(arr) ? arr : []);
    setShifts(sorted);
    AsyncStorage.setItem("shifts", JSON.stringify(sorted));
  };

  // Auth: Firebase restores the last session from device storage after app updates
  // (not a new "auto sign-in" — same account until user taps Logout).
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  // LOAD LOCAL DATA FIRST (sorted newest first)
  useEffect(() => {
    loadLocal();
  }, []);

  const loadLocal = async () => {
    const s = await AsyncStorage.getItem("shifts");
    const n = await AsyncStorage.getItem("userName");
    const dark = await AsyncStorage.getItem("darkMode");
    const monthStart = await AsyncStorage.getItem("monthStartDay");
    if (s) setShifts(sortShiftsByDateNewestFirst(JSON.parse(s)));
    if (n) setUserName(n);
    if (dark === "true") setDarkMode(true);
    if (monthStart != null) {
      const v = parseInt(monthStart, 10);
      if (v >= 1 && v <= 28) setMonthStartDay(v);
    }
  };

  // REAL-TIME CLOUD SYNC (signed in with Google/email)
  useEffect(() => {
    if (!user || !isRegisteredFirebaseUser(user)) return;

    const unsub = onSnapshot(
      collection(db, "users", user.uid, "shifts"),
      async (snapshot) => {
        const cloudShifts = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        const localRaw = await AsyncStorage.getItem("shifts");
        const localShifts = localRaw ? JSON.parse(localRaw) : [];

        const merged = dedupeShiftsByShiftId(cloudShifts);

        // If cloud empty but local has data → push local to cloud (full replace)
        if (merged.length === 0 && localShifts.length > 0) {
          await upsertShiftsToCloud(user.uid, localShifts);
          return;
        }

        // Cloud is source of truth for realtime sync (deduped + sorted)
        setShifts(merged);
        await AsyncStorage.setItem("shifts", JSON.stringify(merged));
      }
    );

    return unsub;
  }, [user]);

  // PROCESS OFFLINE QUEUE WHEN BACK ONLINE (signed in, non-anonymous)
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(
      (state) => {
        if (state.isConnected && user && isRegisteredFirebaseUser(user)) {
          processQueue(async (action) => {
            if (action.type === "ADD_SHIFT") {
              await addShiftToCloud(
                user.uid,
                action.payload
              );
            }
          });
        }
      }
    );

    return unsubscribe;
  }, [user]);

  // Auto cloud backup when app goes to background (signed in, non-anonymous)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "background" || !user || !isRegisteredFirebaseUser(user)) return;
      (async () => {
        try {
          const raw = await AsyncStorage.getItem("shifts");
          const list = raw ? JSON.parse(raw) : [];
          await upsertShiftsToCloud(user.uid, list);
          await setDoc(
            doc(db, "users", user.uid),
            { backup: { shiftCount: Array.isArray(list) ? list.length : 0, updatedAt: new Date().toISOString() } },
            { merge: true }
          );
        } catch (_) {}
      })();
    });
    return () => sub.remove();
  }, [user]);

  const theme = darkMode ? darkTheme : lightTheme;
  const statusBarBg = darkMode ? "#121212" : "#F4F9FD";

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.background }}
    >
      <StatusBar
        style={darkMode ? "light" : "dark"}
        backgroundColor={statusBarBg}
      />

      <View style={{ flex: 1 }}>
        <NavigationContainer>
          <Tab.Navigator
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarActiveTintColor: theme.button,
              tabBarInactiveTintColor: theme.subText,
              tabBarIcon: ({ color }) => {
                let iconName;

                switch (route.name) {
                  case "Home":
                    iconName = "home-outline";
                    break;
                  case "History":
                    iconName = "time-outline";
                    break;
                  case "Stats":
                    iconName = "stats-chart-outline";
                    break;
                  case "Settings":
                    iconName = "settings-outline";
                    break;
                  default:
                    iconName = "ellipse-outline";
                }

                return (
                  <Ionicons
                    name={iconName}
                    size={22}
                    color={color}
                  />
                );
              },
            })}
          >
            <Tab.Screen name="Home">
              {() => (
                <HomeScreen
                  shifts={shifts}
                  setShifts={setShiftsSorted}
                  theme={theme}
                  userName={userName}
                />
              )}
            </Tab.Screen>

            <Tab.Screen name="History">
              {() => (
                <HistoryScreen
                  shifts={shifts}
                  setShifts={setShiftsSorted}
                  theme={theme}
                  user={user}
                />
              )}
            </Tab.Screen>

            <Tab.Screen name="Stats">
              {() => (
                <StatsScreen
                  shifts={shifts}
                  theme={theme}
                  monthStartDay={monthStartDay}
                />
              )}
            </Tab.Screen>

            <Tab.Screen name="Settings">
              {() => (
                <SettingsScreen
                  user={user}
                  userName={userName}
                  setUserName={setUserName}
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                  theme={theme}
                  setShifts={setShiftsSorted}
                  monthStartDay={monthStartDay}
                  setMonthStartDay={setMonthStartDay}
                />
              )}
            </Tab.Screen>
          </Tab.Navigator>
        </NavigationContainer>
        <AdBanner theme={theme} />
      </View>
    </SafeAreaView>
  );
}
