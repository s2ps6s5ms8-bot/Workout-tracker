import { todayLocalIso } from "@/lib/dates";
import type { DraftWorkout } from "./draft";

const DRAFT_KEY = "trainz.activeDraft";

export type StoredDraft = {
  logMode: "split" | "custom";
  draftDayId?: string | null;
  expandedDayId: string | null;
  expandedExerciseKey: string | null;
  savedWorkoutId: string | null;
  draft: DraftWorkout;
};

export function storedDraftDayId(stored: StoredDraft | null | undefined): string | null {
  return stored?.draftDayId ?? stored?.expandedDayId ?? null;
}

export function readStoredDraft(): StoredDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (!parsed || typeof parsed !== "object" || !parsed.draft) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isDraftFromToday(workoutDate: string | undefined, today = todayLocalIso()): boolean {
  return Boolean(workoutDate) && workoutDate === today;
}

export function readCurrentStoredDraft(): StoredDraft | null {
  const stored = readStoredDraft();
  if (!stored) return null;
  if (!isDraftFromToday(stored.draft.workoutDate)) {
    clearStoredDraft();
    return null;
  }
  return stored;
}

export function writeStoredDraft(value: StoredDraft): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
}

export function clearStoredDraft(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DRAFT_KEY);
}
