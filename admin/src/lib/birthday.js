// Mirrors src/birthdayDetection.ts's daysUntilNextBirthday/formatBirthdayDisplay
// (including the Feb 29 -> Feb 28 non-leap-year fallback) so client-side
// display labels always agree with what the server already sorted/filtered by.

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function formatBirthdayDisplay(birthdate) {
  const [year, month, day] = birthdate.split('-');
  return `${day}/${month}/${year}`;
}

export function daysUntilNextBirthday(birthdate, now = new Date()) {
  const [, month, day] = birthdate.split('-').map(Number);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayForYear = (year) => (month === 2 && day === 29 && !isLeapYear(year) ? 28 : day);

  let year = todayMidnight.getFullYear();
  let next = new Date(year, month - 1, dayForYear(year));
  if (next < todayMidnight) {
    year += 1;
    next = new Date(year, month - 1, dayForYear(year));
  }

  const daysUntil = Math.round((next.getTime() - todayMidnight.getTime()) / 86400000);
  return { daysUntil, isToday: daysUntil === 0 };
}

export function daysUntilLabel(daysUntil) {
  if (daysUntil === 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  return `In ${daysUntil} days`;
}

export function getInitials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] || '' : '';
  return (first + last).toUpperCase();
}

// Brand-color pairs, so every generated avatar is a two-tone gradient
// consistent with the rest of the palette (fidelitusgcc.com brand colors).
const BRAND_GRADIENTS = [
  ['#1e50dc', '#2563eb'],
  ['#2563eb', '#38a8f5'],
  ['#38a8f5', '#087da7'],
  ['#087da7', '#3a6090'],
  ['#3a6090', '#6366f1'],
  ['#6366f1', '#1e50dc'],
];

export function colorForName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const [from, to] = BRAND_GRADIENTS[hash % BRAND_GRADIENTS.length];
  return `linear-gradient(135deg, ${from}, ${to})`;
}
