import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { onAuthStateChanged } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

import HomeScreen from "../screens/HomeScreen";
import HistoryScreen from "../screens/HistoryScreen";
import StatsScreen from "../screens/StatsScreen";
import SettingsScreen from "../screens/SettingsScreen";
import UpgradeScreen from "../screens/UpgradeScreen";
import { lightTheme, darkTheme } from "../utils/theme";

const Tab = createBottomTabNavigator();

export default function RootNavigator() {
  const [shifts, setShifts] = useState([]);
  const [userName, setUserName] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return unsub;
  }, []);

  useEffect(() => {
    loadLocal();
  }, []);

  useEffect(() => {
    if (user) autoSync();
  }, [shifts]);

  const loadLocal = async () => {
    const s = await AsyncStorage.getItem("shifts");
    const n = await AsyncStorage.getItem("userName");
    const dark = await AsyncStorage.getItem("darkMode");

    if (s) setShifts(JSON.parse(s));
    if (n) setUserName(n);
    if (dark === "true") setDarkMode(true);
  };

  const autoSync = async () => {
    try {
      await setDoc(doc(db, "users", user.uid), { shifts });
    } catch (e) {
      console.log("Cloud auto-sync failed:", e?.message);
    }
  };

  const theme = darkMode ? darkTheme : lightTheme;

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.background }}
    >
      <StatusBar style={darkMode ? "light" : "dark"} />

      <NavigationContainer>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: theme.button,
            tabBarInactiveTintColor: theme.subText,
            tabBarIcon: ({ color, size }) => {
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
                case "Upgrade":
                  iconName = "diamond-outline";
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
                setShifts={setShifts}
                theme={theme}
              />
            )}
          </Tab.Screen>

          <Tab.Screen name="History">
            {() => (
              <HistoryScreen
                shifts={shifts}
                setShifts={setShifts}
                theme={theme}
              />
            )}
          </Tab.Screen>

          <Tab.Screen name="Stats">
            {() => (
              <StatsScreen
                shifts={shifts}
                theme={theme}
              />
            )}
          </Tab.Screen>

          <Tab.Screen name="Upgrade">
            {() => (
              <UpgradeScreen
                theme={theme}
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
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaView>
  );
}