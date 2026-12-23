export const WEEKDAY_PILLS = [
  { id: 1, short: "M", label: "Mon" },
  { id: 2, short: "T", label: "Tue" },
  { id: 3, short: "W", label: "Wed" },
  { id: 4, short: "T", label: "Thu" },
  { id: 5, short: "F", label: "Fri" },
  { id: 6, short: "S", label: "Sat" },
  { id: 7, short: "S", label: "Sun" },
] as const;

export function normalizeWeekday(value: unknown): number | null {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(num)) return null;
  if (num === 0) return 7;
  if (num >= 1 && num <= 7) return num;
  return null;
}

export function normalizeWeekdays(value: unknown): number[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.replace(/[{}]/g, "").split(",").filter(Boolean)
      : [];
  const unique = new Set<number>();
  for (const item of raw) {
    const day = normalizeWeekday(item);
    if (day) unique.add(day);
  }
  return [...unique].sort((a, b) => a - b);
}

export function isoWeekday(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return weekday === 0 ? 7 : weekday;
}

export function weekdayLabel(weekday: number): string {
  return WEEKDAY_PILLS.find((item) => item.id === weekday)?.label ?? "";
}

export function formatWeekdays(weekdays: number[] | undefined): string {
  return normalizeWeekdays(weekdays)
    .map((day) => weekdayLabel(day))
    .join(" · ");
}

export function toggleWeekdayAssignment<T extends { weekdays: number[] }>(
  days: T[],
  dayIndex: number,
  weekday: number,
): T[] {
  const day = normalizeWeekday(weekday);
  if (!day || dayIndex < 0 || dayIndex >= days.length) return days;
  const alreadyOnDay = days[dayIndex].weekdays.includes(day);
  return days.map((item, index) => {
    const without = item.weekdays.filter((value) => value !== day);
    if (index !== dayIndex) return { ...item, weekdays: without };
    return { ...item, weekdays: alreadyOnDay ? without : [...without, day].sort((a, b) => a - b) };
  });
}
