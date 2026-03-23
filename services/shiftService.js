// services/shiftService.js

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../src/firebase";
import { sortShiftsByDateNewestFirst } from "../src/utils/helpers";

/**
 * Firestore document id for a shift — must match local `shift.id` when present
 * so backup/restore and sync use one doc per shift.
 */
export function stableShiftDocId(shift) {
  if (shift?.id != null && String(shift.id).trim() !== "") {
    return String(shift.id).trim();
  }
  const payload = [
    shift?.date ?? "",
    shift?.crewmate ?? "",
    shift?.hours ?? "",
    String(shift?.notes ?? ""),
  ].join("\u001f");
  let h = 5381;
  for (let i = 0; i < payload.length; i++) {
    h = ((h << 5) + h) ^ payload.charCodeAt(i);
  }
  return `legacy-${(h >>> 0).toString(36)}`;
}

/**
 * Collapse duplicate rows (e.g. legacy addDoc + upsert) to one per logical shift id.
 */
export function dedupeShiftsByShiftId(shifts) {
  const map = new Map();
  for (const s of Array.isArray(shifts) ? shifts : []) {
    const key = stableShiftDocId(s);
    if (!map.has(key)) map.set(key, { ...s, id: key });
  }
  return sortShiftsByDateNewestFirst([...map.values()]);
}

// Add shift to Firestore — same doc id as local so we never duplicate rows
export const addShiftToCloud = async (uid, shift) => {
  try {
    if (!uid || !shift) return;
    const shiftId = stableShiftDocId(shift);
    await setDoc(
      doc(db, "users", uid, "shifts", shiftId),
      {
        ...shift,
        id: shiftId,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.log("Add shift cloud error:", error);
  }
};

// Delete shift from Firestore
export const deleteShiftFromCloud = async (uid, shiftId) => {
  try {
    await deleteDoc(doc(db, "users", uid, "shifts", shiftId));
  } catch (error) {
    console.log("Delete shift cloud error:", error);
  }
};

// Update shift in Firestore
export const updateShiftInCloud = async (uid, shiftId, updates) => {
  try {
    await updateDoc(doc(db, "users", uid, "shifts", shiftId), updates);
  } catch (error) {
    console.log("Update shift cloud error:", error);
  }
};

const CHUNK = 450;

/**
 * Replace cloud shifts with this list: deletes any Firestore docs not in the backup,
 * then writes each shift (full doc replace). Use for "Backup" and background sync.
 */
export const replaceShiftsInCloud = async (uid, shifts) => {
  if (!uid) return;
  const list = Array.isArray(shifts) ? shifts : [];

  const snap = await getDocs(collection(db, "users", uid, "shifts"));
  const existingIds = new Set(snap.docs.map((d) => d.id));

  const desired = list.map((s) => {
    const id = stableShiftDocId(s);
    return { id, data: { ...s, id } };
  });
  const desiredIds = new Set(desired.map((d) => d.id));

  const toDelete = [...existingIds].filter((id) => !desiredIds.has(id));

  for (let i = 0; i < toDelete.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const id of toDelete.slice(i, i + CHUNK)) {
      batch.delete(doc(db, "users", uid, "shifts", id));
    }
    await batch.commit();
  }

  for (let i = 0; i < desired.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const { id, data } of desired.slice(i, i + CHUNK)) {
      const ref = doc(db, "users", uid, "shifts", id);
      batch.set(
        ref,
        {
          ...data,
          id,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    }
    await batch.commit();
  }
};

/** @deprecated Use replaceShiftsInCloud — kept as alias for backup flows */
export const upsertShiftsToCloud = replaceShiftsInCloud;

export const fetchShiftsFromCloud = async (uid) => {
  try {
    if (!uid) return [];
    const snap = await getDocs(collection(db, "users", uid, "shifts"));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    console.log("Fetch shifts cloud error:", error);
    return [];
  }
};
