import { isIsoDate } from "./dates";
import { normalizeWeekdays } from "./weekdays";
import type { ExerciseInput, ExerciseKind, SetInput, SplitInput, WorkoutInput } from "./types";

const MAX_TITLE = 80;
const MAX_NOTES = 2000;
const MAX_EXERCISES = 24;
const MAX_SETS = 20;
const MAX_NAME = 80;

function asTrimmed(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) return null;
  return trimmed;
}

function asOptionalNumber(
  value: unknown,
  min: number,
  max: number,
  integer: boolean,
): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  if (integer && !Number.isInteger(num)) return undefined;
  return num;
}

function parseSet(raw: unknown): SetInput | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const reps = asOptionalNumber(row.reps, 0, 999, true);
  const weightLbs = asOptionalNumber(row.weightLbs, 0, 2000, false);
  const durationSeconds = asOptionalNumber(row.durationSeconds, 0, 86400, true);
  const distanceMiles = asOptionalNumber(row.distanceMiles, 0, 1000, false);
  if (
    reps === undefined ||
    weightLbs === undefined ||
    durationSeconds === undefined ||
    distanceMiles === undefined
  ) {
    return null;
  }
  return { reps, weightLbs, durationSeconds, distanceMiles };
}

function parseExercise(raw: unknown): ExerciseInput | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const name = asTrimmed(row.name, MAX_NAME);
  const kind = row.kind === "cardio" ? "cardio" : row.kind === "strength" ? "strength" : null;
  if (!name || !kind) return null;
  if (!Array.isArray(row.sets) || row.sets.length === 0 || row.sets.length > MAX_SETS) {
    return null;
  }
  const sets: SetInput[] = [];
  for (const item of row.sets) {
    const parsed = parseSet(item);
    if (!parsed) return null;
    sets.push(parsed);
  }
  const muscleGroup =
    typeof row.muscleGroup === "string" && row.muscleGroup.trim() !== ""
      ? row.muscleGroup.trim()
      : null;
  return { name, kind: kind as ExerciseKind, muscleGroup, sets };
}

export function parseWorkoutInput(raw: unknown): WorkoutInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Invalid workout." };
  const row = raw as Record<string, unknown>;
  const title = asTrimmed(row.title, MAX_TITLE);
  if (!title) return { error: "Add a workout title." };
  if (typeof row.workoutDate !== "string" || !isIsoDate(row.workoutDate)) {
    return { error: "Pick a valid date." };
  }
  const notes =
    row.notes === undefined || row.notes === null
      ? ""
      : typeof row.notes === "string"
        ? row.notes.trim()
        : null;
  if (notes === null || notes.length > MAX_NOTES) return { error: "Notes are too long." };
  if (!Array.isArray(row.exercises) || row.exercises.length === 0) {
    return { error: "Add at least one exercise." };
  }
  if (row.exercises.length > MAX_EXERCISES) return { error: "Too many exercises." };
  const exercises: ExerciseInput[] = [];
  for (const item of row.exercises) {
    const parsed = parseExercise(item);
    if (!parsed) return { error: "Check each exercise name and set." };
    exercises.push(parsed);
  }
  return { title, workoutDate: row.workoutDate, notes, exercises };
}

const MAX_DAYS = 14;
const MAX_DAY_EXERCISES = 16;

export function parseSplitInput(raw: unknown): SplitInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Invalid split." };
  const row = raw as Record<string, unknown>;
  const name = asTrimmed(row.name, MAX_TITLE);
  if (!name) return { error: "Add a split name." };
  if (!Array.isArray(row.days) || row.days.length === 0) {
    return { error: "Add at least one workout day." };
  }
  if (row.days.length > MAX_DAYS) return { error: "Too many workout days." };
  const days: SplitInput["days"] = [];
  for (const item of row.days) {
    if (!item || typeof item !== "object") return { error: "Check each workout day." };
    const day = item as Record<string, unknown>;
    const dayName = asTrimmed(day.name, MAX_TITLE);
    if (!dayName) return { error: "Name each workout day." };
    if (!Array.isArray(day.exercises) || day.exercises.length === 0) {
      return { error: `Add at least one exercise to ${dayName}.` };
    }
    if (day.exercises.length > MAX_DAY_EXERCISES) return { error: "Too many exercises on one day." };
    const exercises: ExerciseInput[] = [];
    for (const exercise of day.exercises) {
      const parsed = parseExercise(exercise);
      if (!parsed) return { error: "Check each exercise name and set." };
      exercises.push(parsed);
    }
    days.push({ name: dayName, weekdays: normalizeWeekdays(day.weekdays), exercises });
  }
  return { name, days };
}
