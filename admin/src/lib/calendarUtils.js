const CATEGORY_COLORS = {
  Birthday: { bg: 'rgba(236,72,153,0.22)', text: '#f9a8d4', border: 'rgba(236,72,153,0.5)' },
  Anniversary: { bg: 'rgba(168,85,247,0.22)', text: '#d8b4fe', border: 'rgba(168,85,247,0.5)' },
  Meeting: { bg: 'rgba(56,168,245,0.22)', text: '#7dd3fc', border: 'rgba(56,168,245,0.5)' },
  'Company Event': { bg: 'rgba(52,211,153,0.22)', text: '#6ee7b7', border: 'rgba(52,211,153,0.5)' },
  Festival: { bg: 'rgba(250,204,21,0.22)', text: '#fde047', border: 'rgba(250,204,21,0.5)' },
  Holiday: { bg: 'rgba(251,146,60,0.22)', text: '#fdba74', border: 'rgba(251,146,60,0.5)' },
  'Custom Event': { bg: 'rgba(148,163,184,0.22)', text: '#cbd5e1', border: 'rgba(148,163,184,0.5)' },
};
const DEFAULT_CATEGORY_COLOR = { bg: 'rgba(148,163,184,0.22)', text: '#cbd5e1', border: 'rgba(148,163,184,0.5)' };

export function categoryColor(category) {
  return CATEGORY_COLORS[category] || DEFAULT_CATEGORY_COLOR;
}

/** YYYY-MM-DD for a Date, in local time (matches how event dates are stored/compared as plain date strings). */
export function toDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function startOfWeek(date) {
  // Monday-start week, matching the reference layout (Mon .. Sun).
  const d = new Date(date);
  const day = d.getDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** The 42 days (6 full weeks) making up a month-view grid, including leading/trailing days from adjacent months. */
export function getMonthGridDays(anchorDate) {
  const firstOfMonth = startOfMonth(anchorDate);
  const gridStart = startOfWeek(firstOfMonth);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export function getWeekDays(anchorDate) {
  const weekStart = startOfWeek(anchorDate);
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function weekdayLabel(date) {
  const day = date.getDay();
  return WEEKDAY_LABELS[day === 0 ? 6 : day - 1];
}

export function formatMonthYear(date) {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function formatDayHeading(date) {
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

/** Minutes since midnight from an "HH:MM" string; null input returns null. */
export function timeToMinutes(time) {
  if (!time) return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function formatHourLabel(hour) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
}

// Shared by the time grid's rendering and its drag/resize math -- both need
// to agree on exactly the same pixel-to-minute conversion, or a dragged
// event would render at a different time than the one actually saved.
export const GRID_START_HOUR = 6;
export const GRID_END_HOUR = 22;
export const GRID_HOUR_HEIGHT = 56; // px

/** Minutes since midnight (clamped to the grid's visible window) for a Y offset within the time grid. */
export function minutesFromGridY(y) {
  const minutes = GRID_START_HOUR * 60 + (y / GRID_HOUR_HEIGHT) * 60;
  return Math.min(Math.max(minutes, GRID_START_HOUR * 60), GRID_END_HOUR * 60);
}

/** Rounds minutes-since-midnight to the nearest 15-minute mark. */
export function roundToQuarterHour(minutes) {
  return Math.round(minutes / 15) * 15;
}

export function minutesToTimeString(minutes) {
  const clamped = Math.max(0, Math.min(minutes, 23 * 60 + 59));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Clamps a (month, day) birthdate onto a real calendar date in `year`, handling Feb 29 in a non-leap year by falling back to Feb 28. */
export function birthdayInYear(birthMonth, birthDay, year) {
  const daysInMonth = new Date(year, birthMonth + 1, 0).getDate();
  return new Date(year, birthMonth, Math.min(birthDay, daysInMonth));
}

/**
 * Read-only, synthesized "virtual" calendar entries for every employee's
 * birthday falling within [rangeStart, rangeEnd] -- NOT real Event rows, and
 * never sent to the backend. Birthdays stay owned entirely by the existing,
 * separate birthday-poster pipeline (Employee.birthdate + its own cron);
 * this only mirrors them onto the calendar for display.
 */
export function computeVirtualBirthdayEvents(employees, rangeStart, rangeEnd) {
  const virtual = [];
  const startYear = rangeStart.getFullYear();
  const endYear = rangeEnd.getFullYear();
  for (const emp of employees) {
    if (!emp.birthdate) continue;
    const [, bm, bd] = emp.birthdate.split('-').map(Number);
    for (let year = startYear; year <= endYear; year++) {
      const occurrence = birthdayInYear(bm - 1, bd, year);
      if (occurrence < rangeStart || occurrence > rangeEnd) continue;
      virtual.push({
        id: `virtual-birthday-${emp.id}-${year}`,
        isVirtualBirthday: true,
        employeeId: emp.id,
        name: `${emp.fullName}'s Birthday`,
        category: 'Birthday',
        eventDate: toDateKey(occurrence),
        eventTime: null,
        endDate: null,
        endTime: null,
        isAllDay: true,
        status: 'active',
        description: null,
        location: null,
        meetingUrl: null,
        ownerId: null,
        tags: [],
        recipients: [],
        reminders: [],
      });
    }
  }
  return virtual;
}

export const MEETING_WORKING_START_HOUR = 9;
export const MEETING_WORKING_END_HOUR = 18;

/**
 * Client-side "find a meeting time": scans [searchStart, searchEnd] for `durationMinutes`
 * slots inside a fixed 9am-6pm working-hours window where none of `attendeeIds` has a
 * conflicting (non-cancelled, non-virtual) event. Reuses already-fetched events -- no
 * separate availability/free-busy endpoint needed.
 */
export function findAvailableSlots(attendeeIds, durationMinutes, searchStart, searchEnd, allEvents, maxResults = 8) {
  const results = [];
  const ids = new Set(attendeeIds);
  if (ids.size === 0) return results;

  const STEP_MINUTES = 15;
  const workStart = MEETING_WORKING_START_HOUR * 60;
  const workEnd = MEETING_WORKING_END_HOUR * 60;
  const now = new Date();
  const todayKey = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let cursor = new Date(searchStart);
  const last = new Date(searchEnd);

  while (cursor <= last && results.length < maxResults) {
    const dayKey = toDateKey(cursor);
    // Never suggest a slot that's already in the past today.
    const dayStart = dayKey === todayKey ? Math.max(workStart, Math.ceil(nowMinutes / STEP_MINUTES) * STEP_MINUTES) : workStart;
    const busyRanges = allEvents
      .filter((e) => {
        if (e.eventDate !== dayKey || e.status === 'cancelled' || e.isVirtualBirthday) return false;
        const eventIds = eventAttendeeIds(e);
        return [...ids].some((id) => eventIds.has(id));
      })
      .map((e) => {
        if (e.isAllDay || !e.eventTime) return [0, 24 * 60];
        const start = timeToMinutes(e.eventTime);
        const end = e.endTime && e.endDate === e.eventDate ? timeToMinutes(e.endTime) : start + 30;
        return [start, end];
      });

    for (let start = dayStart; start + durationMinutes <= workEnd; start += STEP_MINUTES) {
      const slotEnd = start + durationMinutes;
      const overlaps = busyRanges.some(([bStart, bEnd]) => start < bEnd && bStart < slotEnd);
      if (!overlaps) {
        results.push({ date: dayKey, startTime: minutesToTimeString(start), endTime: minutesToTimeString(slotEnd) });
        if (results.length >= maxResults) break;
      }
    }
    cursor = addDays(cursor, 1);
  }
  return results;
}

export function eventAttendeeIds(event) {
  const ids = new Set(event.recipients.filter((r) => r.type === 'employee').map((r) => r.value));
  if (event.ownerId) ids.add(event.ownerId);
  return ids;
}

function timeRangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * True when `candidate` (moved/resized to `newDate`/`newStartTime`..`newEndTime`) would share an
 * attendee or owner with another already-loaded, non-cancelled event whose time range overlaps it
 * on the same day. A display-derived warning for drag/resize, not a hard server-side constraint.
 */
export function findConflict(candidate, newDate, newStartTime, newEndTime, allEvents) {
  if (!newEndTime) return null;
  const candidateIds = eventAttendeeIds(candidate);
  if (candidateIds.size === 0) return null;
  const newStart = timeToMinutes(newStartTime);
  const newEnd = timeToMinutes(newEndTime);

  for (const other of allEvents) {
    if (other.id === candidate.id || other.isVirtualBirthday) continue;
    if (other.status === 'cancelled') continue;
    if (other.eventDate !== newDate || other.isAllDay || !other.eventTime) continue;
    const otherStart = timeToMinutes(other.eventTime);
    const otherEnd = other.endTime && other.endDate === other.eventDate ? timeToMinutes(other.endTime) : otherStart + 30;
    if (!timeRangesOverlap(newStart, newEnd, otherStart, otherEnd)) continue;
    const otherIds = eventAttendeeIds(other);
    const shared = [...candidateIds].some((id) => otherIds.has(id));
    if (shared) return other;
  }
  return null;
}
