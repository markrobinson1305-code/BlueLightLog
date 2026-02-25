import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  StyleSheet,
  ScrollView,
  Switch,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import * as LocalAuthentication from "expo-local-authentication";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

const Tab = createBottomTabNavigator();

/* ========================= */
/* HELPERS */
/* ========================= */
const greetingForTime = (name) => {
  const h = new Date().getHours();
  let g = "Good evening";
  if (h < 12) g = "Good morning";
  else if (h < 18) g = "Good afternoon";
  return name ? `${g}, ${name}` : g;
};

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB");

/* ========================= */
/* APP ROOT */
/* ========================= */
export default function App() {
  const [shifts, setShifts] = useState([]);
  const [userName, setUserName] = useState("");
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const isPremium = true; // dev unlocked

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    const s = await AsyncStorage.getItem("shifts");
    const n = await AsyncStorage.getItem("userName");
    const bio = await AsyncStorage.getItem("biometricEnabled");

    if (s) setShifts(JSON.parse(s));
    if (n) setUserName(n);
    if (bio === "true" && isPremium) {
      setBiometricEnabled(true);
      setLocked(true);
    }
  };

  useEffect(() => {
    if (locked && biometricEnabled && isPremium) authenticate();
  }, [locked]);

  const authenticate = async () => {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock Blue Light Duty Log",
    });
    if (res.success) setLocked(false);
    else Alert.alert("Authentication failed");
  };

  if (locked && biometricEnabled && isPremium) {
    return (
      <SafeAreaView style={styles.lock}>
        <Text style={styles.lockText}>Locked</Text>
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Home">
          {() => (
            <HomeScreen
              greeting={greetingForTime(userName)}
              shifts={shifts}
              setShifts={setShifts}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="History">
          {() => (
            <HistoryScreen
              shifts={shifts}
              setShifts={setShifts}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="Stats">
          {() => <StatsScreen shifts={shifts} />}
        </Tab.Screen>

        <Tab.Screen name="Settings">
          {() => (
            <SettingsScreen
              userName={userName}
              setUserName={setUserName}
              biometricEnabled={biometricEnabled}
              setBiometricEnabled={setBiometricEnabled}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  );
}

/* ========================= */
/* HOME – ADD SHIFT */
/* ========================= */
function HomeScreen({ greeting, shifts, setShifts }) {
  const [hours, setHours] = useState("");
  const [crewmate, setCrewmate] = useState("");
  const [notes, setNotes] = useState("");

  const addShift = async () => {
    if (!hours) {
      Alert.alert("Enter hours worked");
      return;
    }

    const shift = {
      id: Date.now().toString(),
      hours,
      crewmate,
      notes,
      date: new Date().toISOString(),
    };

    const updated = [shift, ...shifts];
    setShifts(updated);
    await AsyncStorage.setItem("shifts", JSON.stringify(updated));

    setHours("");
    setCrewmate("");
    setNotes("");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView>
        <Text style={styles.title}>{greeting}</Text>

        <TextInput
          style={styles.input}
          placeholder="Hours worked"
          keyboardType="numeric"
          value={hours}
          onChangeText={setHours}
        />

        <TextInput
          style={styles.input}
          placeholder="Crewmate"
          value={crewmate}
          onChangeText={setCrewmate}
        />

        <TextInput
          style={[styles.input, { height: 80 }]}
          placeholder="Notes (optional)"
          multiline
          value={notes}
          onChangeText={setNotes}
        />

        <TouchableOpacity style={styles.btn} onPress={addShift}>
          <Text>Add shift</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ========================= */
/* HISTORY */
/* ========================= */
function HistoryScreen({ shifts, setShifts }) {
  const deleteShift = async (id) => {
    const updated = shifts.filter((s) => s.id !== id);
    setShifts(updated);
    await AsyncStorage.setItem("shifts", JSON.stringify(updated));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={shifts}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text>{formatDate(item.date)}</Text>
            <Text>Hours: {item.hours}</Text>
            {item.crewmate ? (
              <Text>Crewmate: {item.crewmate}</Text>
            ) : null}
            {item.notes ? <Text>Notes: {item.notes}</Text> : null}

            <TouchableOpacity
              style={styles.delete}
              onPress={() => deleteShift(item.id)}
            >
              <Text>Delete</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

/* ========================= */
/* STATS */
/* ========================= */
function StatsScreen({ shifts }) {
  const totalHours = shifts.reduce(
    (sum, s) => sum + Number(s.hours),
    0
  );

  const exportPDF = async () => {
    const html = `
      <h1>Blue Light Duty Log</h1>
      <p>Total shifts: ${shifts.length}</p>
      <p>Total hours: ${totalHours}</p>
    `;
    const file = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(file.uri);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <Text>Total shifts: {shifts.length}</Text>
      <Text>Total hours: {totalHours}</Text>

      <TouchableOpacity style={styles.btn} onPress={exportPDF}>
        <Text>Export PDF</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

/* ========================= */
/* SETTINGS */
/* ========================= */
function SettingsScreen({
  userName,
  setUserName,
  biometricEnabled,
  setBiometricEnabled,
}) {
  const toggleBio = async (v) => {
    setBiometricEnabled(v);
    await AsyncStorage.setItem("biometricEnabled", v.toString());
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TextInput
        style={styles.input}
        placeholder="Your name"
        value={userName}
        onChangeText={async (v) => {
          setUserName(v);
          await AsyncStorage.setItem("userName", v);
        }}
      />

      <View style={styles.row}>
        <Text>Fingerprint lock</Text>
        <Switch value={biometricEnabled} onValueChange={toggleBio} />
      </View>
    </SafeAreaView>
  );
}

/* ========================= */
/* STYLES */
/* ========================= */
const styles = StyleSheet.create({
  safe: {
    flex: 1,
    padding: 20,
    backgroundColor: "#F4F9FD",
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    marginBottom: 10,
  },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  btn: {
    backgroundColor: "#BBDEFB",
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  delete: {
    marginTop: 8,
    padding: 8,
    backgroundColor: "#eee",
    borderRadius: 6,
    alignItems: "center",
  },
  card: {
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 8,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 20,
  },
  lock: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#102A43",
  },
  lockText: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "bold",
  },
});