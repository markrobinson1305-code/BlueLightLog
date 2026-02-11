import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function App() {
  const [tab, setTab] = useState("dashboard");
  const [screen, setScreen] = useState("main");
  const [shifts, setShifts] = useState([]);
  const [selectedShift, setSelectedShift] = useState(null);

  const [userName, setUserName] = useState("");
  const [tempName, setTempName] = useState("");

  const [hours, setHours] = useState("");
  const [jobs, setJobs] = useState("");
  const [crewmate, setCrewmate] = useState("");
  const [description, setDescription] = useState("");
  const [lastCrewmate, setLastCrewmate] = useState("");

  const crewmateInputRef = useRef(null);

  useEffect(() => {
    loadShifts();
    loadLastCrewmate();
    loadUserName();
  }, []);

  useEffect(() => {
    if (screen === "addShift" && crewmateInputRef.current) {
      setTimeout(() => {
        crewmateInputRef.current.focus();
      }, 100);
    }
  }, [screen]);

  const loadUserName = async () => {
    const stored = await AsyncStorage.getItem("userName");
    if (stored) {
      setUserName(stored);
      setTempName(stored);
    }
  };

  const saveUserName = async () => {
    if (!tempName.trim()) {
      await AsyncStorage.removeItem("userName");
      setUserName("");
      return;
    }

    setUserName(tempName.trim());
    await AsyncStorage.setItem("userName", tempName.trim());
  };

  const loadShifts = async () => {
    const stored = await AsyncStorage.getItem("shifts");
    if (stored) setShifts(JSON.parse(stored));
  };

  const saveShifts = async (data) => {
    await AsyncStorage.setItem("shifts", JSON.stringify(data));
  };

  const loadLastCrewmate = async () => {
    const stored = await AsyncStorage.getItem("lastCrewmate");
    if (stored) setLastCrewmate(stored);
  };

  const saveLastCrewmate = async (name) => {
    await AsyncStorage.setItem("lastCrewmate", name);
  };

  const addShift = () => {
    if (!hours) return;

    const now = new Date();

    const newShift = {
      id: Date.now().toString(),
      hours,
      jobs,
      crewmate,
      description,
      date: now.toLocaleDateString(),
      month: now.getMonth(),
      year: now.getFullYear(),
    };

    const updated = [newShift, ...shifts];
    setShifts(updated);
    saveShifts(updated);

    if (crewmate) {
      setLastCrewmate(crewmate);
      saveLastCrewmate(crewmate);
    }

    setHours("");
    setJobs("");
    setDescription("");
    setScreen("main");
  };

  const deleteShift = (id) => {
    const filtered = shifts.filter((s) => s.id !== id);
    setShifts(filtered);
    saveShifts(filtered);
    setScreen("main");
  };

  const totalHours = shifts.reduce(
    (sum, s) => sum + Number(s.hours || 0),
    0
  );

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const monthlyShifts = shifts.filter(
    (s) => s.month === currentMonth && s.year === currentYear
  );

  const monthlyHours = monthlyShifts.reduce(
    (sum, s) => sum + Number(s.hours || 0),
    0
  );

  const monthLabel = now.toLocaleString("default", {
    month: "long",
    year: "numeric",
  });

  const hourNow = now.getHours();
  let greeting = "Hello";
  if (hourNow < 12) greeting = "Good morning";
  else if (hourNow < 18) greeting = "Good afternoon";
  else greeting = "Good evening";

  const greetingText = userName
    ? `${greeting}, ${userName}.`
    : `${greeting}.`;

  const lastShift = shifts[0];

  // ---------------- DASHBOARD ----------------
  const renderDashboard = () => (
    <ScrollView style={styles.content}>
      <Text style={styles.greeting}>
        {greetingText}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>All Time</Text>
        <Text style={styles.stat}>{shifts.length} shifts</Text>
        <Text style={styles.subStat}>{totalHours} hours</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{monthLabel}</Text>
        <Text style={styles.stat}>{monthlyShifts.length} shifts</Text>
        <Text style={styles.subStat}>{monthlyHours} hours</Text>
      </View>

      {lastShift && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Last Shift</Text>
          <Text style={styles.lastShiftText}>
            👥 {lastShift.crewmate || "N/A"}
          </Text>
          <Text style={styles.lastShiftText}>
            ⏱ {lastShift.hours} hrs • 🚑 {lastShift.jobs}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={styles.button}
        onPress={() => {
          setCrewmate(lastCrewmate);
          setScreen("addShift");
        }}
      >
        <Text style={styles.buttonText}>+ Add Shift</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  // ---------------- SETTINGS ----------------
  const renderSettings = () => (
    <View style={styles.content}>
      <Text style={styles.title}>Settings</Text>

      <Text style={styles.settingLabel}>Your Name (optional)</Text>
      <TextInput
        style={styles.input}
        value={tempName}
        onChangeText={setTempName}
        placeholder="Enter your name"
        placeholderTextColor="#888"
      />

      <TouchableOpacity style={styles.button} onPress={saveUserName}>
        <Text style={styles.buttonText}>Save</Text>
      </TouchableOpacity>

      <Text style={styles.helperText}>
        Leave blank to disable name in greeting.
      </Text>
    </View>
  );

  // ---------------- HISTORY ----------------
  const renderHistory = () => (
    <FlatList
      style={{ padding: 20 }}
      data={shifts}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.shiftItem}
          onPress={() => {
            setSelectedShift(item);
            setScreen("viewShift");
          }}
        >
          <Text style={styles.shiftText}>
            👥 {item.crewmate || "N/A"}
          </Text>
          <Text style={styles.shiftText}>
            ⏱ {item.hours} hrs • 🚑 {item.jobs}
          </Text>
        </TouchableOpacity>
      )}
    />
  );

  if (screen === "addShift") {
    return (
      <ScrollView style={styles.content}>
        <Text style={styles.title}>Add Shift</Text>

        <TextInput
          ref={crewmateInputRef}
          style={styles.input}
          placeholder="Crewmate"
          placeholderTextColor="#888"
          value={crewmate}
          onChangeText={setCrewmate}
        />

        <TextInput
          style={styles.input}
          placeholder="Hours Worked"
          placeholderTextColor="#888"
          keyboardType="numeric"
          value={hours}
          onChangeText={setHours}
        />

        <TextInput
          style={styles.input}
          placeholder="Number of Jobs"
          placeholderTextColor="#888"
          keyboardType="numeric"
          value={jobs}
          onChangeText={setJobs}
        />

        <TextInput
          style={[styles.input, { height: 100 }]}
          placeholder="Notes (optional)"
          placeholderTextColor="#888"
          multiline
          value={description}
          onChangeText={setDescription}
        />

        <TouchableOpacity style={styles.button} onPress={addShift}>
          <Text style={styles.buttonText}>Save Shift</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, { backgroundColor: "#444" }]}
          onPress={() => setScreen("main")}
        >
          <Text style={styles.buttonText}>Cancel</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {tab === "dashboard" && renderDashboard()}
      {tab === "history" && renderHistory()}
      {tab === "settings" && renderSettings()}

      <View style={styles.tabBar}>
        <TouchableOpacity onPress={() => setTab("dashboard")}>
          <Text style={tab === "dashboard" ? styles.activeTab : styles.tab}>
            📊
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setTab("history")}>
          <Text style={tab === "history" ? styles.activeTab : styles.tab}>
            📜
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setTab("settings")}>
          <Text style={tab === "settings" ? styles.activeTab : styles.tab}>
            ⚙️
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0A1F44" },
  content: { flex: 1, padding: 20 },
  greeting: { fontSize: 22, color: "#fff", marginBottom: 20 },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#fff",
    textAlign: "center",
    marginBottom: 20,
  },
  settingLabel: { color: "#ccc", marginBottom: 5 },
  helperText: { color: "#888", marginTop: 10, fontSize: 12 },
  card: {
    backgroundColor: "#1F3A6D",
    padding: 20,
    borderRadius: 12,
    marginBottom: 15,
  },
  cardTitle: { color: "#00BFFF", fontSize: 16 },
  stat: { color: "#fff", fontSize: 22, fontWeight: "bold" },
  subStat: { color: "#ccc", marginTop: 5 },
  lastShiftText: { color: "#fff", marginTop: 5 },
  input: {
    backgroundColor: "#1F3A6D",
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    color: "#fff",
  },
  button: {
    backgroundColor: "#E10600",
    padding: 15,
    borderRadius: 10,
    marginTop: 10,
  },
  buttonText: { color: "#fff", textAlign: "center", fontWeight: "bold" },
  shiftItem: {
    backgroundColor: "#1F3A6D",
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
  },
  shiftText: { color: "#fff" },
  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: "#1F3A6D",
    paddingVertical: 15,
  },
  tab: { fontSize: 22, opacity: 0.5 },
  activeTab: { fontSize: 22, opacity: 1 },
});
