import React, { useState, useContext, useRef, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import {
  getOvertime,
  formatOvertime,
  filterShiftsByRange,
} from "../utils/helpers";
export default function HistoryScreen({ shifts = [], setShifts, theme }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const bottomPadding = insets.bottom + 80;
  const swipeRefs = useRef({});

  const closeAllSwipes = () => {
    try {
      Object.values(swipeRefs.current).forEach((ref) => {
        // Swipeable exposes a close() method
        ref?.close?.();
      });
    } catch (_) {}
  };
  const [range, setRange] = useState("all"); // all | week | month
  const [searchQuery, setSearchQuery] = useState("");
  const [flagFilter, setFlagFilter] = useState("none"); // none | meal | ot
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => new Date());

  const exportShifts = async () => {
    if (!shifts || shifts.length === 0) {
      Alert.alert("Nothing to export", "You don't have any shifts yet.");
      return;
    }

    try {
      const headers = [
        "Date",
        "Hours",
        "Crewmate",
        "Notes",
        "OffStationMealBreak",
        "OffStationMealBreakCode",
        "LateMealBreak",
        "LateMealBreakCode",
        "MissedMealBreak",
        "MissedMealBreakCode",
        "LateFinish",
        "StartTime",
        "FinishTime",
      ];

      const csvRows = [headers.join(",")];

      for (const s of shifts) {
        const row = [
          s.date ? new Date(s.date).toISOString() : "",
          s.hours ?? "",
          (s.crewmate ?? "").replace(/,/g, " "),
          (s.notes ?? "").replace(/[\r\n,]+/g, " ").trim(),
          s.offStationMealBreak ? "YES" : "",
          s.offStationMealBreakCode ?? "",
          s.lateMealBreak ? "YES" : "",
          s.lateMealBreakCode ?? "",
          s.missedMealBreak ? "YES" : "",
          s.missedMealBreakCode ?? "",
          s.lateFinish ? "YES" : "",
          s.startTime ?? "",
          s.finishTime ?? "",
        ];

        csvRows.push(row.join(","));
      }

      const csvContent = csvRows.join("\n");
      const fileUri = `${FileSystem.cacheDirectory}bluelight-shifts-${Date.now()}.csv`;

      const utf8 = FileSystem.EncodingType?.UTF8 ?? "utf8";
      await FileSystem.writeAsStringAsync(fileUri, csvContent, {
        encoding: utf8,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert(
          "File saved",
          `Shifts exported to: ${fileUri}\nYou can copy this path using a file manager.`
        );
        return;
      }

      await Sharing.shareAsync(fileUri, {
        mimeType: "text/csv",
        dialogTitle: "Export Blue Light Duty Log shifts",
      });
    } catch (error) {
      console.log("Export shifts error:", error);
      Alert.alert(
        "Export failed",
        "Something went wrong while exporting your shifts. Please try again."
      );
    }
  };

  const importShifts = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.length) return;

      const file = result.assets[0];
      const content = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType?.UTF8 ?? "utf8",
      });

      // Split into logical CSV rows, respecting quoted newlines
      const splitCsvRows = (text) => {
        const rows = [];
        let cur = "";
        let inQuotes = false;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          const next = text[i + 1];
          if (ch === "\"") {
            // Toggle quote state, but handle escaped quotes ("")
            if (inQuotes && next === "\"") {
              cur += "\"";
              i++;
            } else {
              inQuotes = !inQuotes;
              cur += ch;
            }
          } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
            if (cur.trim().length > 0) {
              rows.push(cur);
            }
            cur = "";
            // Skip paired \r\n
            if (ch === "\r" && next === "\n") {
              i++;
            }
          } else {
            cur += ch;
          }
        }
        if (cur.trim().length > 0) {
          rows.push(cur);
        }
        return rows;
      };

      const lines = splitCsvRows(content);
      if (lines.length <= 1) {
        Alert.alert("Import failed", "That file does not contain any data.");
        return;
      }

      // Detect delimiter: support comma, semicolon, or tab
      const detectDelimiter = (line) => {
        const candidates = [",", ";", "\t"];
        let best = ",";
        let bestCount = -1;
        for (const d of candidates) {
          const c = (line.match(new RegExp(`\\${d}`, "g")) || []).length;
          if (c > bestCount) {
            best = d;
            bestCount = c;
          }
        }
        return best;
      };

      const delimiter = detectDelimiter(lines[0]);

      // Simple CSV parser for a single row, respecting quotes and delimiter
      const parseCsvLine = (line) => {
        const out = [];
        let cur = "";
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          const next = line[i + 1];
          if (ch === "\"") {
            if (inQuotes && next === "\"") {
              // Escaped quote
              cur += "\"";
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (ch === delimiter && !inQuotes) {
            out.push(cur);
            cur = "";
          } else {
            cur += ch;
          }
        }
        out.push(cur);
        return out;
      };

      const header = parseCsvLine(lines[0]);

      // Find column index by trying multiple possible header names
      const findIndex = (...names) => {
        for (const name of names) {
          const i = header.findIndex(
            (h) => h.trim().toLowerCase() === name.trim().toLowerCase()
          );
          if (i >= 0) return i;
        }
        return -1;
      };

      const clean = (value) => {
        if (!value) return "";
        let v = value.trim();
        // Strip surrounding double quotes if present
        if (v.length >= 2 && v.startsWith("\"") && v.endsWith("\"")) {
          v = v.slice(1, -1);
        }
        // Unescape CSV double quotes ("")
        v = v.replace(/""/g, "\"");
        return v;
      };

      const isSummaryRow = (firstCell) => {
        const d = (firstCell || "").trim();
        return (
          /^Summary$/i.test(d) ||
          /^Total hours$/i.test(d) ||
          /^Off-station/i.test(d) ||
          /^Late meal/i.test(d) ||
          /^Missed me/i.test(d) ||
          /^Late finish/i.test(d) ||
          /^Overtime$/i.test(d)
        );
      };

      const dataLines = lines.slice(1);
      let cut = dataLines.length;
      for (let i = 0; i < dataLines.length; i++) {
        const cols = parseCsvLine(dataLines[i]);
        const firstCell = cols.length ? clean(cols[0]) : "";
        if (isSummaryRow(firstCell)) {
          cut = i;
          break;
        }
      }
      const linesToImport = dataLines.slice(0, cut);

      const isStatsCsv =
        findIndex("Off-station code") !== -1 &&
        findIndex("Late MB code") !== -1 &&
        findIndex("Missed MB code") !== -1;

      const imported = linesToImport
        .map((line) => {
          const cols = parseCsvLine(line);
          const get = (...names) => {
            const i = findIndex(...names);
            return i >= 0 && i < cols.length ? clean(cols[i]) : "";
          };

          const rawDate = get("Date");

          let parsedDate = null;
          if (rawDate) {
            if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
              parsedDate = new Date(rawDate);
            } else {
              const m = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
              if (m) {
                const [, d, mo, y] = m;
                parsedDate = new Date(
                  Number(y),
                  Number(mo) - 1,
                  Number(d)
                );
              }
            }
          }

          const hours = get("Hours");
          const crewmate = get("Crewmate");
          const notes = get("Notes");

          if (isStatsCsv) {
            // Exact mapping for Stats export CSV like the one you pasted
            const offCode = get("Off-station code");
            const lateCode = get("Late MB code");
            const missedCode = get("Missed MB code");
            const lateFinishFlag = get("Late finish");
            const startTime = get("Start time");
            const finishTime = get("Finish time");

            return {
              id: `import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
              date:
                parsedDate && !isNaN(parsedDate)
                  ? parsedDate.toISOString()
                  : null,
              hours,
              crewmate,
              notes,
              offStationMealBreak: !!offCode,
              offStationMealBreakCode: offCode || undefined,
              lateMealBreak: !!lateCode,
              lateMealBreakCode: lateCode || undefined,
              missedMealBreak: !!missedCode,
              missedMealBreakCode: missedCode || undefined,
              lateFinish:
                (lateFinishFlag || "").trim().toLowerCase() === "yes" ||
                (!!startTime && !!finishTime),
              startTime: startTime || undefined,
              finishTime: finishTime || undefined,
            };
          } else {
            // Generic mapping for older History CSV exports
            const offStationMealBreakCode = get(
              "OffStationMealBreakCode",
              "Off-station code",
              "Off-station"
            );
            const lateMealBreakCode = get(
              "LateMealBreakCode",
              "Late MB code",
              "Late MB cc",
              "Late MB"
            );
            const missedMealBreakCode = get(
              "MissedMealBreakCode",
              "Missed MB code",
              "Missed MB"
            );

            const lateFinishFlag = get("LateFinish", "Late finish");
            const startTime = get("StartTime", "Start time");
            const finishTime = get("FinishTime", "Finish time");

            return {
              id: `import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
              date:
                parsedDate && !isNaN(parsedDate)
                  ? parsedDate.toISOString()
                  : null,
              hours,
              crewmate,
              notes,
              offStationMealBreak:
                get("OffStationMealBreak") === "YES" ||
                (!!offStationMealBreakCode &&
                  offStationMealBreakCode.length > 0),
              offStationMealBreakCode: offStationMealBreakCode || undefined,
              lateMealBreak:
                get("LateMealBreak") === "YES" ||
                (!!lateMealBreakCode && lateMealBreakCode.length > 0),
              lateMealBreakCode: lateMealBreakCode || undefined,
              missedMealBreak:
                get("MissedMealBreak") === "YES" ||
                (!!missedMealBreakCode && missedMealBreakCode.length > 0),
              missedMealBreakCode: missedMealBreakCode || undefined,
              lateFinish:
                lateFinishFlag.toLowerCase() === "yes" ||
                (!!startTime && !!finishTime),
              startTime: startTime || undefined,
              finishTime: finishTime || undefined,
            };
          }
        })
        .filter((s) => s != null);

      const valid = imported.filter((s) => s.date);

      if (valid.length === 0) {
        Alert.alert(
          "Import failed",
          "Could not find any valid rows to import in that file."
        );
        return;
      }

      Alert.alert(
        "Import shifts",
        `Found ${valid.length} shifts in the file. You have ${shifts.length} shifts now. Replace all or add to existing?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Replace all",
            style: "destructive",
            onPress: () => setShifts(valid),
          },
          {
            text: "Add to existing",
            style: "default",
            onPress: () => setShifts([...valid, ...shifts]),
          },
        ]
      );
    } catch (error) {
      console.log("Import shifts error:", error);
      Alert.alert(
        "Import failed",
        "Something went wrong while importing your CSV. Please check the file and try again."
      );
    }
  };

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
          },
        },
      ]
    );
  };

  const q = (searchQuery || "").trim().toLowerCase();
  const rangedShifts =
    range === "month"
      ? (shifts || []).filter((s) => {
          if (!s?.date) return false;
          const d = new Date(s.date);
          const y = selectedMonth.getFullYear();
          const m = selectedMonth.getMonth();
          const start = new Date(y, m, 1, 0, 0, 0, 0);
          const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
          return d >= start && d <= end;
        })
      : filterShiftsByRange(shifts, range);
  const rangedShiftsSorted = [...rangedShifts].sort((a, b) => {
    if (!a?.date && !b?.date) return 0;
    if (!a?.date) return 1;
    if (!b?.date) return -1;
    return new Date(b.date) - new Date(a.date);
  });

  const matchesSearch = (s) =>
    q
      ? (s.crewmate || "").toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q)
      : true;

  const matchesFlagFilter = (s) => {
    if (flagFilter === "none") return true;
    if (flagFilter === "meal") {
      return (
        s.offStationMealBreak ||
        s.lateMealBreak ||
        s.missedMealBreak
      );
    }
    if (flagFilter === "ot") {
      if (!s.lateFinish || !s.startTime || !s.finishTime) return false;
      const { overtimeHours } = getOvertime(
        s.hours,
        s.startTime,
        s.finishTime
      );
      return overtimeHours > 0;
    }
    return true;
  };

  const filteredShifts = rangedShiftsSorted.filter(
    (s) => matchesSearch(s) && matchesFlagFilter(s)
  );

  useEffect(() => {
    const unsubscribe = navigation.addListener("blur", () => {
      closeAllSwipes();
    });
    return unsubscribe;
  }, [navigation]);

  return (
    <View style={[styles.safe, { backgroundColor: theme.background }]}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { color: theme.text }]}>History</Text>
        <View style={styles.topRowButtons}>
          <TouchableOpacity
            style={[
              styles.iconButton,
              flagFilter === "meal" && { backgroundColor: theme.quickBtn },
            ]}
            onPress={() =>
              setFlagFilter((prev) => (prev === "meal" ? "none" : "meal"))
            }
          >
            <Ionicons
              name="cafe-outline"
              size={18}
              color={theme.text ?? "#fff"}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.iconButton,
              flagFilter === "ot" && { backgroundColor: theme.quickBtn },
            ]}
            onPress={() =>
              setFlagFilter((prev) => (prev === "ot" ? "none" : "ot"))
            }
          >
            <Ionicons
              name="time-outline"
              size={18}
              color={theme.text ?? "#fff"}
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={importShifts}>
            <Ionicons
              name="cloud-upload-outline"
              size={18}
              color={theme.text ?? "#fff"}
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={exportShifts}>
            <Ionicons
              name="download-outline"
              size={18}
              color={theme.text ?? "#fff"}
            />
          </TouchableOpacity>
        </View>
      </View>
      <TextInput
        style={[
          styles.searchInput,
          {
            backgroundColor: theme.card,
            borderColor: theme.inputBorder,
            color: theme.text,
          },
        ]}
        placeholder="Search crewmate or notes"
        placeholderTextColor={theme.subText}
        value={searchQuery}
        onChangeText={setSearchQuery}
      />
      <View style={styles.filterRow}>
        {["all", "week", "month"].map((key) => (
          <TouchableOpacity
            key={key}
            style={[
              styles.filterChip,
              {
                backgroundColor:
                  range === key ? theme.quickBtn || theme.card : theme.card,
                borderColor: theme.inputBorder,
              },
            ]}
            onPress={() => {
              if (key === "month") {
                setRange("month");
                setShowMonthPicker(true);
              } else {
                setRange(key);
              }
            }}
          >
            <Text
              style={{
                color: theme.text,
                fontSize: 13,
                fontWeight: range === key ? "600" : "400",
              }}
            >
              {key === "all"
                ? "All"
                : key === "week"
                ? "Week"
                : range === "month"
                  ? `Month (${selectedMonth.toLocaleDateString("en-GB", { month: "short", year: "numeric" })})`
                  : "Month"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {showMonthPicker && (
        <Modal transparent animationType="fade" visible={showMonthPicker}>
          <TouchableOpacity
            style={styles.monthOverlay}
            activeOpacity={1}
            onPress={() => setShowMonthPicker(false)}
          >
            <View style={[styles.monthModal, { backgroundColor: theme.card, borderColor: theme.inputBorder }]}>
              <View style={styles.monthHeader}>
                <TouchableOpacity
                  onPress={() =>
                    setSelectedMonth(
                      new Date(
                        selectedMonth.getFullYear() - 1,
                        selectedMonth.getMonth(),
                        1
                      )
                    )
                  }
                >
                  <Ionicons name="chevron-back" size={30} color={theme.text} />
                </TouchableOpacity>

                <Text style={[styles.monthHeaderText, { color: theme.text }]}>
                  {selectedMonth.toLocaleDateString("en-GB", { year: "numeric" })}
                </Text>

                <TouchableOpacity
                  onPress={() =>
                    setSelectedMonth(
                      new Date(
                        selectedMonth.getFullYear() + 1,
                        selectedMonth.getMonth(),
                        1
                      )
                    )
                  }
                >
                  <Ionicons name="chevron-forward" size={30} color={theme.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.monthGrid}>
                {[
                  "Jan",
                  "Feb",
                  "Mar",
                  "Apr",
                  "May",
                  "Jun",
                  "Jul",
                  "Aug",
                  "Sep",
                  "Oct",
                  "Nov",
                  "Dec",
                ].map((label, monthIndex) => {
                  const isSelected = selectedMonth.getMonth() === monthIndex;
                  return (
                    <TouchableOpacity
                      key={label}
                      style={[
                        styles.monthCell,
                        isSelected && { backgroundColor: theme.button },
                      ]}
                      onPress={() => {
                        setSelectedMonth(
                          new Date(
                            selectedMonth.getFullYear(),
                            monthIndex,
                            1
                          )
                        );
                        setRange("month");
                        setShowMonthPicker(false);
                      }}
                    >
                      <Text
                        style={{
                          color: isSelected ? theme.background : theme.text,
                          fontWeight: isSelected ? "700" : "500",
                          fontSize: 18,
                        }}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </TouchableOpacity>
        </Modal>
      )}
      <FlatList
        data={filteredShifts}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
        keyExtractor={(i) => i.id}
        ListEmptyComponent={
          <Text style={{ color: theme.text }}>
            {shifts.length === 0
              ? "No shifts recorded yet."
              : "No shifts match your search."}
          </Text>
        }
        renderItem={({ item }) => {
          const flags = [];
          const dateStr = item.date
            ? new Date(item.date).toLocaleDateString("en-GB")
            : "No date";
          const hoursStr =
            item.hours != null && String(item.hours).trim() !== ""
              ? `${String(item.hours).replace(/h$/i, "")}h`
              : "";
          const crewmateStr = item.crewmate ? String(item.crewmate) : "";
          const headerStr = [dateStr, hoursStr, crewmateStr]
            .filter(Boolean)
            .join(" – ");

          if (item.offStationMealBreak) flags.push(item.offStationMealBreakCode ? `Off-station MB (${item.offStationMealBreakCode})` : "Off-station MB");
          if (item.lateMealBreak) flags.push(item.lateMealBreakCode ? `Late MB (${item.lateMealBreakCode})` : "Late MB");
          if (item.missedMealBreak) flags.push(item.missedMealBreakCode ? `Missed MB (${item.missedMealBreakCode})` : "Missed MB");
          if (item.lateFinish) {
            const ot = item.startTime && item.finishTime
              ? getOvertime(item.hours, item.startTime, item.finishTime)
              : { overtimeHours: 0 };
            const otStr = formatOvertime(ot.overtimeHours);
            flags.push(
              item.startTime && item.finishTime
                ? `Late finish (${item.startTime}–${item.finishTime})${otStr ? ` · ${otStr}` : ""}`
                : "Late finish"
            );
          }

          const nonEmpty = (v) => {
            const s = v == null ? "" : String(v).trim();
            return s || null;
          };

          const detailLines = [`Date: ${dateStr}`];

          const hoursVal = nonEmpty(item.hours);
          if (hoursVal) detailLines.push(`Hours: ${hoursVal}`);

          const crewmateVal = nonEmpty(item.crewmate);
          if (crewmateVal) detailLines.push(`Crewmate: ${crewmateVal}`);

          const notesVal = nonEmpty(item.notes);
          if (notesVal) detailLines.push(`Notes: ${notesVal}`);

          if (item.offStationMealBreak) {
            const code = nonEmpty(item.offStationMealBreakCode);
            detailLines.push(
              `Off-station MB${code ? ` (${code})` : ""}`
            );
          }

          if (item.lateMealBreak) {
            const code = nonEmpty(item.lateMealBreakCode);
            detailLines.push(`Late MB${code ? ` (${code})` : ""}`);
          }

          if (item.missedMealBreak) {
            const code = nonEmpty(item.missedMealBreakCode);
            detailLines.push(
              `Missed MB${code ? ` (${code})` : ""}`
            );
          }

          if (item.lateFinish) {
            const lateFinishTimes = [item.startTime, item.finishTime]
              .filter(Boolean)
              .join("–");
            if (lateFinishTimes) detailLines.push(`Late finish: ${lateFinishTimes}`);
            else detailLines.push("Late finish: YES");
          }

          let overtimeVal = null;
          if (item.lateFinish && item.startTime && item.finishTime) {
            const { overtimeHours } = getOvertime(
              item.hours,
              item.startTime,
              item.finishTime
            );
            overtimeVal = formatOvertime(overtimeHours) || "On time";
          }
          if (overtimeVal) detailLines.push(`Overtime: ${overtimeVal}`);

          // Flags already appear above in the card, so we don't repeat them here.

          const shiftDetails = detailLines.join("\n");

          return (
            <Swipeable
              ref={(ref) => {
                swipeRefs.current[item.id] = ref;
              }}
              renderLeftActions={() => (
                <View style={styles.swipeLeftActions}>
                  <TouchableOpacity
                    style={[styles.delete, styles.swipeActionBtn]}
                    onPress={() => {
                      closeAllSwipes();
                      deleteShift(item.id);
                    }}
                  >
                    <Text style={{ fontSize: 12 }}>Delete</Text>
                  </TouchableOpacity>
                </View>
              )}
              renderRightActions={() => (
                <View style={styles.swipeRightActions}>
                  <TouchableOpacity
                    style={[styles.editBtn, styles.swipeActionBtn]}
                    onPress={() => {
                      closeAllSwipes();
                      navigation.navigate("Home", { editingShift: item });
                    }}
                  >
                    <Text style={{ fontSize: 12 }}>Edit</Text>
                  </TouchableOpacity>
                </View>
              )}
            >
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.card },
                ]}
              >
                <View style={styles.cardHeaderRow}>
                <Text
                  style={{ color: theme.text }}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {headerStr}
                </Text>
                <TouchableOpacity
                  onPress={() => Alert.alert("Shift details", shiftDetails)}
                  style={{ padding: 4 }}
                >
                  <Ionicons
                    name="document-text-outline"
                    size={18}
                    color={theme.subText ?? "#888"}
                    style={styles.notesIcon}
                  />
                </TouchableOpacity>
                </View>

                {item.notes ? (
                  <TouchableOpacity
                    onPress={() => Alert.alert("Notes", String(item.notes))}
                  >
                    <Text
                      style={{ color: theme.text }}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Notes: {item.notes}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {flags.length > 0 && (
                  <Text
                    style={{ color: theme.subText, marginTop: 2 }}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {flags.join(" • ")}
                  </Text>
                )}
              </View>
            </Swipeable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: "600",
  },
  topRowButtons: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginLeft: 4,
    borderWidth: 1,
    borderColor: "#444",
  },
  searchInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginTop: 15,
    marginBottom: 12,
  },
  filterRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
    marginBottom: 12,
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 8,
  },
  card: {
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  notesIcon: {
    marginLeft: 6,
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
    marginTop: 6,
  },
  editBtn: {
    padding: 6,
    backgroundColor: "#eee",
    borderRadius: 6,
  },
  delete: {
    padding: 6,
    backgroundColor: "#ffdddd",
    borderRadius: 6,
  },
  swipeLeftActions: {
    width: 110,
    justifyContent: "center",
    alignItems: "flex-start",
    paddingHorizontal: 12,
  },
  swipeRightActions: {
    width: 110,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingHorizontal: 12,
  },
  swipeActionBtn: {
    marginTop: 0,
    marginBottom: 0,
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
  flagsContainer: {
    marginTop: 8,
  },
  flagRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    marginRight: 8,
  },
  mealBreakCodeInput: {
    marginTop: 4,
    padding: 8,
    fontSize: 14,
  },

  monthOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.25)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  monthModal: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 22,
    minHeight: 300,
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  monthHeaderText: {
    fontSize: 24,
    fontWeight: "700",
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  monthCell: {
    width: "25%",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
    borderRadius: 10,
  },
});