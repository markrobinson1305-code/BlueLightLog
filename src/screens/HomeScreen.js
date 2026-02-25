import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function HomeScreen({
  greeting,
  shifts,
  setShifts,
  theme,
}) {
  const [hours, setHours] = useState("");
  const [crewmate, setCrewmate] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [crewList, setCrewList] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    loadCrew();
  }, []);

  const loadCrew = async () => {
    const saved = await AsyncStorage.getItem("crewList");
    if (saved) setCrewList(JSON.parse(saved));
  };

  const saveCrewIfNew = async (name) => {
    if (!name) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    if (!crewList.includes(trimmed)) {
      const updated = [...crewList, trimmed];
      setCrewList(updated);
      await AsyncStorage.setItem(
        "crewList",
        JSON.stringify(updated)
      );
    }
  };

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
      date: date.toISOString(),
    };

    const updated = [shift, ...shifts];
    setShifts(updated);
    await AsyncStorage.setItem(
      "shifts",
      JSON.stringify(updated)
    );

    await saveCrewIfNew(crewmate);

    setHours("");
    setCrewmate("");
    setNotes("");
    setShowDropdown(false);
  };

  const filteredCrew = crewList.filter((name) =>
    name.toLowerCase().includes(crewmate.toLowerCase())
  );

  // Weekly total
  const thisWeekTotal = shifts
    .filter((s) => {
      const shiftDate = new Date(s.date);
      const now = new Date();
      const weekAgo = new Date();
      weekAgo.setDate(now.getDate() - 7);
      return shiftDate >= weekAgo;
    })
    .reduce((sum, s) => sum + Number(s.hours), 0);

  return (
    <ScrollView
      style={[
        styles.safe,
        { backgroundColor: theme.background },
      ]}
    >
      <Text style={[styles.title, { color: theme.text }]}>
        {greeting}
      </Text>

      <Text style={{ color: theme.text }}>
        This Wek: {thisWeekTotal} hrs
      </Text>

      {/* Date */}
      <TouchableOpacity
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
          },
        ]}
        onPress={() => setShowDatePicker(true)}
      >
        <Text style={{ color: theme.text }}>
          {date.toLocaleDateString("en-GB")}
        </Text>
      </TouchableOpacity>

      {showDatePicker && (
        <DateTimePicker
          value={date}
          mode="date"
          display="default"
          onChange={(event, selectedDate) => {
            setShowDatePicker(false);
            if (selectedDate) setDate(selectedDate);
          }}
        />
      )}

      {/* Quick Buttons */}
      <View style={styles.quickRow}>
        {[8, 10, 12].map((h) => (
          <TouchableOpacity
            key={h}
            style={[
              styles.quickBtn,
              {
                backgroundColor:
                  hours === String(h)
                    ? theme.button
                    : theme.card,
              },
            ]}
            onPress={() => setHours(String(h))}
          >
            <Text style={{ color: theme.text }}>
              {h}h
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
            color: theme.text,
          },
        ]}
        placeholder="Custom hours"
        placeholderTextColor={theme.subText}
        keyboardType="numeric"
        value={hours}
        onChangeText={setHours}
      />

      {/* Crewmate */}
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
            color: theme.text,
          },
        ]}
        placeholder="Crewmate"
        placeholderTextColor={theme.subText}
        value={crewmate}
        onChangeText={(text) => {
          setCrewmate(text);
          setShowDropdown(true);
        }}
      />

      {showDropdown && filteredCrew.length > 0 && (
        <View style={styles.dropdown}>
          {filteredCrew.map((name) => (
            <TouchableOpacity
              key={name}
              style={styles.dropdownItem}
              onPress={() => {
                setCrewmate(name);
                setShowDropdown(false);
              }}
            >
              <Text style={{ color: theme.text }}>
                {name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
            color: theme.text,
            height: 80,
          },
        ]}
        placeholder="Notes (optional)"
        placeholderTextColor={theme.subText}
        multiline
        value={notes}
        onChangeText={setNotes}
      />

      <TouchableOpacity
        style={[
          styles.btn,
          { backgroundColor: theme.button },
        ]}
        onPress={addShift}
      >
        <Text style={{ color: theme.text }}>
          Add Shift
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  title: { fontSize: 22, fontWeight: "bold", marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  btn: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  quickRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  quickBtn: {
    padding: 10,
    borderRadius: 8,
    width: "30%",
    alignItems: "center",
  },
  dropdown: {
    backgroundColor: "#eee",
    borderRadius: 6,
    marginBottom: 10,
  },
  dropdownItem: {
    padding: 10,
  },
});