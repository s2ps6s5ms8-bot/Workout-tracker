const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function mondayOfWeek(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  const offset = weekday === 0 ? 6 : weekday - 1;
  return addDays(isoDate, -offset);
}

export function dateForWeekday(today: string, weekday: number): string {
  return addDays(mondayOfWeek(today), weekday - 1);
}

export const APP_TIME_ZONE = "America/Indiana/Indianapolis";

export function todayLocalIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function msUntilNextLocalMidnight(now = new Date()): number {
  const today = todayLocalIso(now);
  let low = now.getTime();
  let high = low + 36 * 60 * 60 * 1000;
  while (high - low > 1000) {
    const mid = Math.floor((low + high) / 2);
    if (todayLocalIso(new Date(mid)) === today) low = mid;
    else high = mid;
  }
  return Math.max(1000, high - now.getTime());
}

export function liveSaveAllowed(workoutDate: string, today = todayLocalIso()): boolean {
  return workoutDate === today;
}
