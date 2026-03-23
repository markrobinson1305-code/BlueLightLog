import React, { useState } from "react";
import { Text, TouchableOpacity, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  formatDate,
  getOvertime,
  formatOvertime,
  filterShiftsByRange,
  RANGE_LABELS,
} from "../utils/helpers";

export default function StatsScreen({ shifts = [], theme, monthStartDay = 1 }) {
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom + 80;
  const [range, setRange] = useState("thisMonth");

  const rangedShifts = filterShiftsByRange(shifts, range, { monthStartDay });

  const safeNum = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const totalHours = rangedShifts.reduce(
    (sum, s) => sum + safeNum(s.hours),
    0
  );

  const offStationMealBreakCount = rangedShifts.filter(
    (s) => s.offStationMealBreak
  ).length;
  const lateMealBreakCount = rangedShifts.filter(
    (s) => s.lateMealBreak
  ).length;
  const missedMealBreakCount = rangedShifts.filter(
    (s) => s.missedMealBreak
  ).length;
  const lateFinishCount = rangedShifts.filter((s) => s.lateFinish).length;

  const totalOvertimeHours = rangedShifts.reduce((sum, s) => {
    if (!s.lateFinish || !s.startTime || !s.finishTime) return sum;
    const { overtimeHours } = getOvertime(s.hours, s.startTime, s.finishTime);
    return sum + safeNum(overtimeHours);
  }, 0);

  // StatsScreen now only shows summary stats and range filters.
  const ordinal = (n) => {
    const v = n % 100;
    if (v >= 11 && v <= 13) return `${n}th`;
    switch (n % 10) {
      case 1:
        return `${n}st`;
      case 2:
        return `${n}nd`;
      case 3:
        return `${n}rd`;
      default:
        return `${n}th`;
    }
  };

  const thisMonthChipLabel = `This month (${ordinal(monthStartDay)})`;

  return (
    <View
      style={[
        styles.safe,
        { backgroundColor: theme.background, paddingBottom: bottomPadding },
      ]}
    >
      <Text style={{ color: theme.text, fontSize: 20, marginBottom: 10 }}>
        Statistics
      </Text>

      <Text style={{ color: theme.text }}>
        Total shifts ({RANGE_LABELS[range] || "All time"}):{" "}
        {Array.isArray(rangedShifts) ? rangedShifts.length : 0}
      </Text>

      <Text style={{ color: theme.text, marginBottom: 15 }}>
        Total hours ({RANGE_LABELS[range] || "All time"}):{" "}
        {Number.isFinite(totalHours) ? totalHours : 0}
      </Text>

      <View style={{ marginBottom: 15 }}>
        <Text style={{ color: theme.text }}>
          Off-station meal breaks: {offStationMealBreakCount}
        </Text>
        <Text style={{ color: theme.text }}>
          Late meal breaks: {lateMealBreakCount}
        </Text>
        <Text style={{ color: theme.text }}>
          Missed meal breaks: {missedMealBreakCount}
        </Text>
        <Text style={{ color: theme.text }}>
          Late finishes: {lateFinishCount}
        </Text>
        <Text style={{ color: theme.text }}>
          Overtime:{" "}
          {Number.isFinite(totalOvertimeHours) && totalOvertimeHours > 0
            ? `${totalOvertimeHours.toFixed(1)}h`
            : "0h"}
        </Text>
      </View>

      <View style={styles.filterBlock}>
        {[["thisWeek", "last7"], ["thisMonth", "last30"], ["all"]].map(
          (rowKeys, rowIndex) => (
          <View key={rowIndex} style={styles.filterRowLine}>
            {rowKeys.map((key) => (
              <TouchableOpacity
                key={key}
                style={[
                  styles.filterChip,
                  rowKeys.length === 1 && styles.filterChipFull,
                  {
                    backgroundColor:
                      range === key ? theme.button : theme.card,
                    borderColor: theme.inputBorder,
                  },
                ]}
                onPress={() => setRange(key)}
              >
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 13,
                    fontWeight: range === key ? "600" : "400",
                    textAlign: "center",
                  }}
                >
                  {key === "thisMonth"
                    ? thisMonthChipLabel
                    : key === "thisWeek"
                    ? "This week (Mon)"
                    : RANGE_LABELS[key] || "All"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  filterBlock: {
    marginTop: 8,
    marginBottom: 12,
    gap: 8,
  },
  filterRowLine: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
  },
  filterChipFull: {
    flex: 1,
  },
  btn: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
});
