export const greetingForTime = (name) => {
  const h = new Date().getHours();
  let g = "Good evening";
  if (h < 12) g = "Good morning";
  else if (h < 18) g = "Good afternoon";
  return name ? `${g}, ${name}` : g;
};

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB");

// ----- Time range helpers -----

export const RANGE_LABELS = {
  all: "All time",
  thisWeek: "This week",
  last7: "Last 7 days",
  thisMonth: "This month",
  last30: "Last 30 days",
};

/** Day-of-month options for "month starts on" (1st = 1, custom = 2–28). */
export const MONTH_START_OPTIONS = { first: 1, customMin: 2, customMax: 28 };

/** Sort shifts by date descending (newest first). */
export function sortShiftsByDateNewestFirst(shifts) {
  if (!Array.isArray(shifts)) return [];
  return [...shifts].sort((a, b) => new Date(b.date) - new Date(a.date));
}

/**
 * @param {object} [opts] - { monthStartDay: 1-28 }; "This week" uses Monday as week start.
 */
export function filterShiftsByRange(shifts, range, opts = {}) {
  if (!Array.isArray(shifts)) return shifts || [];
  if (range === "week") range = "last7";
  if (range === "month") range = "last30";
  if (range === "all") return shifts || [];

  const monthStartDay = Math.min(28, Math.max(1, Number(opts.monthStartDay) || 1));
  const weekStartDay = 1;

  const now = new Date();
  let start = null;
  let end = now;

  if (range === "last7") {
    start = new Date();
    start.setDate(now.getDate() - 7);
  } else if (range === "last30") {
    start = new Date();
    start.setDate(now.getDate() - 30);
  } else if (range === "thisWeek") {
    start = new Date(now);
    const day = start.getDay();
    const diff = (day - weekStartDay + 7) % 7;
    start.setDate(start.getDate() - diff);
    start.setHours(0, 0, 0, 0);
  } else if (range === "thisMonth") {
    const d = now.getDate();
    if (d >= monthStartDay) {
      start = new Date(now.getFullYear(), now.getMonth(), monthStartDay);
      end = new Date(now.getFullYear(), now.getMonth() + 1, monthStartDay - 1);
    } else {
      start = new Date(now.getFullYear(), now.getMonth() - 1, monthStartDay);
      end = new Date(now.getFullYear(), now.getMonth(), monthStartDay - 1);
    }
    start.setHours(0, 0, 0, 0);
  }

  if (!start) return shifts || [];

  return (shifts || []).filter((s) => {
    if (!s.date) return false;
    const d = new Date(s.date);
    return d >= start && d <= end;
  });
}

/** Parse "HH:mm" or "H:mm" to decimal hours (e.g. "09:00" -> 9, "18:30" -> 18.5). */
function timeStringToHours(str) {
  if (!str || typeof str !== "string") return 0;
  const [h, m] = str.trim().split(":").map(Number);
  return (h || 0) + (m || 0) / 60;
}

/**
 * Overtime = actual duration (finish - start) minus scheduled hours.
 * Returns { actualHours, overtimeHours } (overtimeHours is 0 if finish is on time or early).
 */
export function getOvertime(scheduledHours, startTimeStr, finishTimeStr) {
  const scheduled = parseFloat(scheduledHours) || 0;
  const start = timeStringToHours(startTimeStr);
  const finish = timeStringToHours(finishTimeStr);
  const actualHours = Math.max(0, finish - start);
  const overtimeHours = Math.max(0, actualHours - scheduled);
  return { actualHours, overtimeHours };
}

/** Format overtime for display: "1h overtime", "30m overtime", or null if none. */
export function formatOvertime(overtimeHours) {
  if (!overtimeHours || overtimeHours <= 0) return null;
  const h = Math.floor(overtimeHours);
  const m = Math.round((overtimeHours - h) * 60);
  if (h > 0 && m > 0) return `${h}h ${m}m overtime`;
  if (h > 0) return `${h}h overtime`;
  return `${m}m overtime`;
}