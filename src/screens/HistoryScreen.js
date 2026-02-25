import React, { useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function HistoryScreen({ shifts = [], setShifts, theme }) {
  const [editingId, setEditingId] = useState(null);
  const [editHours, setEditHours] = useState("");
  const [editCrewmate, setEditCrewmate] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const deleteShift = async (id) => {
    Alert.alert(
      "Delete shift?",
      "This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const updated = shifts.filter((s) => s.id !== id);
            setShifts(updated);
            await AsyncStorage.setItem("shifts", JSON.stringify(updated));
          },
        },
      ]
    );
  };

  const startEditing = (item) => {
    setEditingId(item.id);
    setEditHours(item.hours || "");
    setEditCrewmate(item.crewmate || "");
    setEditNotes(item.notes || "");
  };

  const saveEdit = async (id) => {
    const updated = shifts.map((s) =>
      s.id === id
        ? {
            ...s,
            hours: editHours,
            crewmate: editCrewmate,
            notes: editNotes,
          }
        : s
    );

    setShifts(updated);
    await AsyncStorage.setItem("shifts", JSON.stringify(updated));
    setEditingId(null);
  };

  return (
    <View style={[styles.safe, { backgroundColor: theme.background }]}>
      <FlatList
        data={shifts}
        keyExtractor={(i) => i.id}
        ListEmptyComponent={
          <Text style={{ color: theme.text }}>
            No shifts recorded yet.
          </Text>
        }
        renderItem={({ item }) => {
          const isEditing = editingId === item.id;

          return (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card },
              ]}
            >
              <Text style={{ color: theme.text }}>
                {item.date
                  ? new Date(item.date).toLocaleDateString("en-GB")
                  : "No date"}
              </Text>

              {isEditing ? (
                <>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.inputBorder,
                        color: theme.text,
                      },
                    ]}
                    value={editHours}
                    onChangeText={setEditHours}
                    keyboardType="numeric"
                  />

                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.inputBorder,
                        color: theme.text,
                      },
                    ]}
                    value={editCrewmate}
                    onChangeText={setEditCrewmate}
                  />

                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.inputBorder,
                        color: theme.text,
                      },
                    ]}
                    value={editNotes}
                    onChangeText={setEditNotes}
                    multiline
                  />

                  <View style={styles.row}>
                    <TouchableOpacity
                      style={[
                        styles.saveBtn,
                        { backgroundColor: theme.quickBtnSelected },
                      ]}
                      onPress={() => saveEdit(item.id)}
                    >
                      <Text style={{ color: "#fff" }}>Save</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={() => setEditingId(null)}
                    >
                      <Text>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <Text style={{ color: theme.text }}>
                    Hours: {item.hours}
                  </Text>

                  {item.crewmate ? (
                    <Text style={{ color: theme.text }}>
                      Crewmate: {item.crewmate}
                    </Text>
                  ) : null}

                  {item.notes ? (
                    <Text style={{ color: theme.text }}>
                      Notes: {item.notes}
                    </Text>
                  ) : null}

                  <View style={styles.row}>
                    <TouchableOpacity
                      style={styles.editBtn}
                      onPress={() => startEditing(item)}
                    >
                      <Text>Edit</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.delete}
                      onPress={() => deleteShift(item.id)}
                    >
                      <Text>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  card: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 6,
    padding: 8,
    marginTop: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
  },
  editBtn: {
    padding: 8,
    backgroundColor: "#eee",
    borderRadius: 6,
  },
  delete: {
    padding: 8,
    backgroundColor: "#ffdddd",
    borderRadius: 6,
  },
  saveBtn: {
    padding: 8,
    borderRadius: 6,
  },
  cancelBtn: {
    padding: 8,
    backgroundColor: "#ccc",
    borderRadius: 6,
  },
});