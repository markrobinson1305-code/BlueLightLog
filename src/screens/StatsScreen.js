import React from "react";
import { Text, TouchableOpacity, StyleSheet, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export default function StatsScreen({ shifts, theme }) {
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
    <View style={[styles.safe, { backgroundColor: theme.background }]}>
      <Text style={{ color: theme.text }}>
        Total shifts: {shifts.length}
      </Text>
      <Text style={{ color: theme.text }}>
        Total hours: {totalHours}
      </Text>

      <TouchableOpacity style={[styles.btn, { backgroundColor: theme.button }]} onPress={exportPDF}>
        <Text style={{ color: theme.text }}>Export PDF</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  btn: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
});