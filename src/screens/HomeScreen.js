import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRoute, useNavigation } from "@react-navigation/native";
import DateTimePicker from "@react-native-community/datetimepicker";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { addToQueue } from "../../services/syncService";
import { getOvertime, formatOvertime } from "../utils/helpers";

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Good evening";
}

function formatTimeForDisplay(d) {
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function parseTimeToDate(str) {
  if (!str) return null;
  const [h, m] = str.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

export default function HomeScreen({
  shifts,
  setShifts,
  theme,
  userName = "",
}) {
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const navigation = useNavigation();
  const editingShift = route.params?.editingShift ?? null;
  const displayName = (userName || "").trim();
  const greeting = getTimeGreeting();
  const bottomPadding = insets.bottom + 80;

  const [hours, setHours] = useState("");
  const [crewmate, setCrewmate] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [crewList, setCrewList] = useState([]);
  const [offStationMealBreak, setOffStationMealBreak] = useState(false);
  const [lateMealBreak, setLateMealBreak] = useState(false);
  const [missedMealBreak, setMissedMealBreak] = useState(false);
  const [lateFinish, setLateFinish] = useState(false);
  const [startTime, setStartTime] = useState(() => {
    const d = new Date();
    d.setHours(9, 0, 0, 0);
    return d;
  });
  const [finishTime, setFinishTime] = useState(() => {
    const d = new Date();
    d.setHours(17, 0, 0, 0);
    return d;
  });
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showFinishTimePicker, setShowFinishTimePicker] = useState(false);
  const [showCustomHours, setShowCustomHours] = useState(false);
  const [offStationMealBreakCode, setOffStationMealBreakCode] = useState("");
  const [lateMealBreakCode, setLateMealBreakCode] = useState("");
  const [missedMealBreakCode, setMissedMealBreakCode] = useState("");
  const [showMealBreakOptions, setShowMealBreakOptions] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [preFilled, setPreFilled] = useState(false);
  const [showCrewSuggestions, setShowCrewSuggestions] = useState(false);
  const scrollRef = useRef(null);
  const crewmateY = useRef(0);
  const notesY = useRef(0);
  const customHoursRef = useRef(null);

  useEffect(() => {
    loadCrew();
  }, []);

  // Reset form when leaving the Home screen while editing an existing shift
  useEffect(() => {
    const unsubscribe = navigation.addListener("blur", () => {
      if (!editingShift) return;
      // Clear route param so we return to "Add Shift"
      navigation.setParams({ editingShift: undefined });
      // Reset form fields to their default "new shift" state
      setHours("");
      setCrewmate("");
      setNotes("");
      setShowCustomHours(false);
      setDate(new Date());
      setOffStationMealBreak(false);
      setLateMealBreak(false);
      setMissedMealBreak(false);
      setLateFinish(false);
      setOffStationMealBreakCode("");
      setLateMealBreakCode("");
      setMissedMealBreakCode("");
      setShowMealBreakOptions(false);
      setPreFilled(false);
    });
    return unsubscribe;
  }, [navigation, editingShift]);

  // Pre-fill form when navigating from History "Edit" (editingShift in params)
  useEffect(() => {
    if (!editingShift) return;
    setHours(editingShift.hours ?? "");
    setCrewmate(editingShift.crewmate ?? "");
    setNotes(editingShift.notes ?? "");
    setDate(editingShift.date ? new Date(editingShift.date) : new Date());
    setOffStationMealBreak(!!editingShift.offStationMealBreak);
    setLateMealBreak(!!editingShift.lateMealBreak);
    setMissedMealBreak(!!editingShift.missedMealBreak);
    setLateFinish(!!editingShift.lateFinish);
    setOffStationMealBreakCode(editingShift.offStationMealBreakCode ?? "");
    setLateMealBreakCode(editingShift.lateMealBreakCode ?? "");
    setMissedMealBreakCode(editingShift.missedMealBreakCode ?? "");
    const defaultStart = () => {
      const d = new Date();
      d.setHours(9, 0, 0, 0);
      return d;
    };
    const defaultFinish = () => {
      const d = new Date();
      d.setHours(17, 0, 0, 0);
      return d;
    };
    setStartTime(
      parseTimeToDate(editingShift.startTime) || defaultStart()
    );
    setFinishTime(
      parseTimeToDate(editingShift.finishTime) || defaultFinish()
    );
    setShowMealBreakOptions(
      !!(
        editingShift.offStationMealBreak ||
        editingShift.lateMealBreak ||
        editingShift.missedMealBreak ||
        editingShift.lateFinish
      )
    );
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [editingShift?.id]);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardVisible(true)
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardVisible(false)
    );
    return () => {
      show.remove();
      hide.remove();
    };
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

    const isEdit = !!editingShift;
    const shift = {
      id: isEdit ? editingShift.id : Date.now().toString(),
      hours,
      crewmate,
      notes,
      date: date.toISOString(),
      offStationMealBreak,
      lateMealBreak,
      missedMealBreak,
      lateFinish,
      ...(lateFinish && {
        startTime: formatTimeForDisplay(startTime),
        finishTime: formatTimeForDisplay(finishTime),
      }),
      offStationMealBreakCode: offStationMealBreakCode.trim() || undefined,
      lateMealBreakCode: lateMealBreakCode.trim() || undefined,
      missedMealBreakCode: missedMealBreakCode.trim() || undefined,
    };

    if (isEdit) {
      const updated = shifts.map((s) => (s.id === editingShift.id ? shift : s));
      setShifts(updated);
      navigation.setParams({ editingShift: undefined });
    } else {
      const updated = [shift, ...shifts];
      setShifts(updated);
      await addToQueue({ type: "ADD_SHIFT", payload: shift });
    }

    await saveCrewIfNew(crewmate);

    setHours("");
    setCrewmate("");
    setNotes("");
    setShowCustomHours(false);
    setOffStationMealBreak(false);
    setLateMealBreak(false);
    setMissedMealBreak(false);
    setLateFinish(false);
    setOffStationMealBreakCode("");
    setLateMealBreakCode("");
    setMissedMealBreakCode("");
    setShowMealBreakOptions(false);
    setPreFilled(false);
  };

  const duplicateLastShift = () => {
    if (preFilled) {
      setHours("");
      setCrewmate("");
      setNotes("");
      setShowCustomHours(false);
      setDate(new Date());
      setOffStationMealBreak(false);
      setLateMealBreak(false);
      setMissedMealBreak(false);
      setLateFinish(false);
      setOffStationMealBreakCode("");
      setLateMealBreakCode("");
      setMissedMealBreakCode("");
      setShowMealBreakOptions(false);
      setPreFilled(false);
      return;
    }
    if (shifts.length === 0) return;
    const last = shifts[0];
    setHours(last.hours || "");
    setCrewmate(last.crewmate || "");
    setNotes(last.notes || "");
    setDate(new Date());
    setShowCustomHours(false);
    setOffStationMealBreak(!!last.offStationMealBreak);
    setLateMealBreak(!!last.lateMealBreak);
    setMissedMealBreak(!!last.missedMealBreak);
    setLateFinish(!!last.lateFinish);
    setOffStationMealBreakCode(last.offStationMealBreakCode || "");
    setLateMealBreakCode(last.lateMealBreakCode || "");
    setMissedMealBreakCode(last.missedMealBreakCode || "");
    setShowMealBreakOptions(last.offStationMealBreak || last.lateMealBreak || last.missedMealBreak || last.lateFinish);
    if (last.startTime) setStartTime(parseTimeToDate(last.startTime));
    if (last.finishTime) setFinishTime(parseTimeToDate(last.finishTime));
    setPreFilled(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const filteredCrew = crewList.filter((name) =>
    name.toLowerCase().includes(crewmate.toLowerCase())
  );

  const thisWeekTotal = shifts
    .filter((s) => {
      const shiftDate = new Date(s.date);
      const now = new Date();
      const weekAgo = new Date();
      weekAgo.setDate(now.getDate() - 7);
      return shiftDate >= weekAgo;
    })
    .reduce((sum, s) => sum + Number(s.hours), 0);

  const scrollToFocused = (yRef, offset = 100) => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, yRef.current - offset),
        animated: true,
      });
    }, 100);
  };

  const bottomPad = keyboardVisible ? 280 : bottomPadding;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
    >
      <ScrollView
        ref={scrollRef}
        style={[styles.safe, { backgroundColor: theme.background }]}
        contentContainerStyle={{ paddingBottom: bottomPad }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={true}
      >
      <Text style={[styles.greeting, { color: theme.text }]}>
        {displayName ? `${greeting}, ${displayName}.` : `${greeting}.`}
      </Text>
      <Text style={[styles.title, { color: theme.text }]}>
        {editingShift ? "Edit shift" : "Add Shift"}
      </Text>

      <Text style={{ color: theme.text, marginBottom: 12 }}>
        This Week: {thisWeekTotal} hrs
      </Text>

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

      <View style={styles.quickRow}>
        {[8, 10, 12].map((h, idx) => (
          <TouchableOpacity
            key={h}
            style={[
              styles.quickBtn,
              {
                backgroundColor:
                  hours === String(h)
                    ? theme.button
                    : theme.card,
                marginLeft: idx === 0 ? 0 : 4,
                marginRight: 4,
              },
            ]}
            onPress={() => {
              customHoursRef.current?.blur?.();
              const next = String(h);
              // Toggle off if tapping the already-selected button again
              if (!showCustomHours && hours === next) {
                setHours("");
                setShowCustomHours(false);
              } else {
                setHours(next);
                setShowCustomHours(false);
              }
            }}
          >
            <Text style={{ color: theme.text }}>
              {h}h
            </Text>
          </TouchableOpacity>
        ))}

        <TextInput
          style={[
            styles.quickBtn,
            styles.quickBtnCustom,
            {
              // Keep this input visually consistent (don't turn blue on focus).
              backgroundColor: theme.card,
              textAlign: "center",
              fontWeight: "400",
              color: theme.text,
              marginLeft: 4,
              marginRight: 4,
            },
          ]}
          ref={customHoursRef}
          value={
            showCustomHours
              ? hours
              : hours && String(hours).trim() !== ""
                ? hours
                : "X"
          }
          editable
          keyboardType="numeric"
          caretColor={theme.text}
          selectionColor={theme.text}
          selectTextOnFocus={false}
          onFocus={() => {
            if (!showCustomHours) setShowCustomHours(true);
          }}
          onBlur={() => {
            setShowCustomHours(false);
          }}
          onChangeText={(t) => {
            // Allow numbers + optional decimal; keep it simple.
            const cleaned = t.replace(/[^\d.]/g, "");
            setHours(cleaned);
          }}
        />

        <TouchableOpacity
          style={[
            styles.quickBtn,
            styles.quickBtnLast,
            {
              backgroundColor: theme.quickBtn,
              marginLeft: 4,
              marginRight: 0,
              opacity: shifts.length > 0 ? 1 : 0.45,
            },
          ]}
          disabled={shifts.length === 0}
          onPress={() => {
            customHoursRef.current?.blur?.();
            if (shifts.length === 0) {
              Alert.alert(
                "No previous shift",
                "Add at least one shift in History first, then you can copy the last one here."
              );
              return;
            }
            duplicateLastShift();
          }}
        >
          <Text style={{ color: theme.text }}>Last</Text>
        </TouchableOpacity>
      </View>

      <View
        onLayout={(e) => {
          crewmateY.current = e.nativeEvent.layout.y;
        }}
      >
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
            setShowCrewSuggestions(true);
          }}
          onFocus={() => {
            setShowCrewSuggestions(true);
            scrollToFocused(crewmateY, 80);
          }}
          onBlur={() => saveCrewIfNew(crewmate)}
        />
        {showCrewSuggestions &&
          crewmate.trim().length > 0 &&
          filteredCrew.length > 0 && (
          <View style={[styles.dropdown, { marginBottom: 12 }]}>
            {filteredCrew.map((name) => (
              <TouchableOpacity
                key={name}
                style={styles.dropdownItem}
                onPress={() => {
                  setCrewmate(name);
                  setShowCrewSuggestions(false);
                }}
              >
                <Text style={{ color: theme.text }}>{name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={[
          styles.mealBreakToggle,
          {
            borderColor: theme.inputBorder,
            backgroundColor: theme.card,
          },
        ]}
        onPress={() => setShowMealBreakOptions((v) => !v)}
      >
        <Text style={[styles.mealBreakToggleText, { color: theme.text }]}>
          {(showMealBreakOptions ? "Hide options" : "Edit meal break / late finish").toUpperCase()}
        </Text>
      </TouchableOpacity>

      {showMealBreakOptions && (
        <>
          <View style={styles.flagsRow}>
            <TouchableOpacity
              style={styles.flagItem}
              onPress={() => {
                setOffStationMealBreak((v) => {
                  if (!v) {
                    setMissedMealBreak(false);
                    setMissedMealBreakCode("");
                  }
                  return !v;
                });
              }}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: theme.inputBorder,
                    backgroundColor: offStationMealBreak
                      ? theme.button
                      : theme.card,
                  },
                ]}
              />
              <Text style={{ color: theme.text, flex: 1 }}>
                Off-station meal break
              </Text>
            </TouchableOpacity>
          </View>
          {offStationMealBreak && (
            <TextInput
              style={[
                styles.mealBreakCodeInput,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  marginLeft: 26,
                },
              ]}
              placeholder="Code"
              placeholderTextColor={theme.subText}
              value={offStationMealBreakCode}
              onChangeText={setOffStationMealBreakCode}
            />
          )}

          <View style={styles.flagsRow}>
            <TouchableOpacity
              style={styles.flagItem}
              onPress={() => {
                setLateMealBreak((v) => {
                  if (!v) {
                    setMissedMealBreak(false);
                    setMissedMealBreakCode("");
                  }
                  return !v;
                });
              }}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: theme.inputBorder,
                    backgroundColor: lateMealBreak ? theme.button : theme.card,
                  },
                ]}
              />
              <Text style={{ color: theme.text, flex: 1 }}>
                Late meal break
              </Text>
            </TouchableOpacity>
          </View>
          {lateMealBreak && (
            <TextInput
              style={[
                styles.mealBreakCodeInput,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  marginLeft: 26,
                },
              ]}
              placeholder="Code"
              placeholderTextColor={theme.subText}
              value={lateMealBreakCode}
              onChangeText={setLateMealBreakCode}
            />
          )}

          <View style={styles.flagsRow}>
            <TouchableOpacity
              style={styles.flagItem}
              onPress={() => {
                setMissedMealBreak((v) => {
                  if (!v) {
                    setOffStationMealBreak(false);
                    setLateMealBreak(false);
                    setOffStationMealBreakCode("");
                    setLateMealBreakCode("");
                  }
                  return !v;
                });
              }}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: theme.inputBorder,
                    backgroundColor: missedMealBreak
                      ? theme.button
                      : theme.card,
                  },
                ]}
              />
              <Text style={{ color: theme.text, flex: 1 }}>
                Missed meal break
              </Text>
            </TouchableOpacity>
          </View>
          {missedMealBreak && (
            <TextInput
              style={[
                styles.mealBreakCodeInput,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  marginLeft: 26,
                },
              ]}
              placeholder="Code"
              placeholderTextColor={theme.subText}
              value={missedMealBreakCode}
              onChangeText={setMissedMealBreakCode}
            />
          )}

          <View style={styles.flagsRow}>
            <TouchableOpacity
              style={styles.flagItem}
              onPress={() => setLateFinish((v) => !v)}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: theme.inputBorder,
                    backgroundColor: lateFinish ? theme.button : theme.card,
                  },
                ]}
              />
              <Text style={{ color: theme.text, flex: 1 }}>
                Late finish
              </Text>
            </TouchableOpacity>
          </View>

          {lateFinish && (
            <>
              <TouchableOpacity
                style={[
                  styles.input,
                  styles.quickRow,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.inputBorder,
                    marginTop: 12,
                    marginLeft: 26,
                  },
                ]}
                onPress={() => setShowStartTimePicker(true)}
              >
                <Text style={{ color: theme.text }}>Start time</Text>
                <Text style={{ color: theme.text, fontWeight: "600" }}>
                  {formatTimeForDisplay(startTime)}
                </Text>
              </TouchableOpacity>
              {showStartTimePicker && (
                <DateTimePicker
                  value={startTime}
                  mode="time"
                  display="default"
                  onChange={(event, selected) => {
                    setShowStartTimePicker(false);
                    if (selected) setStartTime(selected);
                  }}
                />
              )}
              <TouchableOpacity
                style={[
                  styles.input,
                  styles.quickRow,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.inputBorder,
                    marginTop: 8,
                    marginLeft: 26,
                  },
                ]}
                onPress={() => setShowFinishTimePicker(true)}
              >
                <Text style={{ color: theme.text }}>Finish time</Text>
                <Text style={{ color: theme.text, fontWeight: "600" }}>
                  {formatTimeForDisplay(finishTime)}
                </Text>
              </TouchableOpacity>
              {showFinishTimePicker && (
                <DateTimePicker
                  value={finishTime}
                  mode="time"
                  display="default"
                  onChange={(event, selected) => {
                    setShowFinishTimePicker(false);
                    if (selected) setFinishTime(selected);
                  }}
                />
              )}
              {hours && (
                <View style={{ marginTop: 8, marginBottom: 16, marginLeft: 26, alignSelf: "stretch" }}>
                  <Text style={{ color: theme.subText, fontSize: 14, textAlign: "right" }}>
                    {(() => {
                      const { actualHours, overtimeHours } = getOvertime(
                        hours,
                        formatTimeForDisplay(startTime),
                        formatTimeForDisplay(finishTime)
                      );
                      const otStr = formatOvertime(overtimeHours);
                      if (otStr) return otStr;
                      return "On time";
                    })()}
                  </Text>
                </View>
              )}
            </>
          )}
        </>
      )}

      <View
        onLayout={(e) => {
          notesY.current = e.nativeEvent.layout.y;
        }}
      >
        <TextInput
          style={[
            styles.input,
            styles.notesInput,
            {
              backgroundColor: theme.card,
              borderColor: theme.inputBorder,
              color: theme.text,
            },
          ]}
          placeholder="Notes"
          placeholderTextColor={theme.subText}
          multiline
          value={notes}
          onChangeText={setNotes}
          onFocus={() => scrollToFocused(notesY, 120)}
        />
      </View>

      <TouchableOpacity
        style={[
          styles.btn,
          { backgroundColor: theme.button },
        ]}
        onPress={addShift}
      >
        <Text style={{ color: theme.text }}>
          {editingShift ? "Save changes" : "Add Shift"}
        </Text>
      </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: 20 },
  greeting: { fontSize: 18, marginBottom: 6 },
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
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: 0,
    marginBottom: 12,
    rowGap: 8,
  },
  quickBtn: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    flexGrow: 1,
    flexBasis: "14%",
    minWidth: 44,
    marginHorizontal: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  quickBtnCustom: {
    flexGrow: 1,
    flexBasis: "18%",
    minWidth: 44,
  },
  quickBtnLast: {
    flexGrow: 0,
    flexShrink: 0,
    minWidth: 52,
    alignSelf: "center",
  },
  dropdown: {
    backgroundColor: "#eee",
    borderRadius: 6,
    marginBottom: 10,
  },
  dropdownItem: {
    padding: 10,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: "bold",
    marginTop: 10,
    marginBottom: 6,
  },
  flagsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  flagItem: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  mealBreakToggle: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
  },
  mealBreakToggleText: {
    fontSize: 13,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    marginRight: 8,
  },
  mealBreakCodeInput: {
    borderWidth: 1,
    borderRadius: 6,
    padding: 8,
    fontSize: 14,
    marginBottom: 8,
  },
  notesInput: {
    minHeight: 88,
    textAlignVertical: "top",
  },
});