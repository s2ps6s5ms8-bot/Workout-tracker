import { sql } from "./db";
import type {
  ExerciseKind,
  ExerciseProgress,
  MuscleGroupProgress,
  ProgressStatus,
  ProgressSummary,
  RecentExercise,
  SetInput,
  WeeklyRecap,
  Workout,
  WorkoutInput,
} from "./types";
import { addDays, isIsoDate, mondayOfWeek } from "./dates";
import { MUSCLE_GROUPS, muscleGroupFor } from "./muscles";
import { listSplits } from "./splits";
import { buildWeeklyRecap } from "./weekly-recap";

type WorkoutRow = {
  id: string;
  title: string;
  workout_date: string;
  notes: string;
  created_at: string | Date;
  updated_at: string | Date;
};

type ExerciseRow = {
  id: string;
  workout_id: string;
  name: string;
  kind: string;
  muscle_group: string | null;
  sort_order: number;
};

type SetRow = {
  id: string;
  exercise_id: string;
  sort_order: number;
  reps: number | string | null;
  weight_lbs: number | string | null;
  duration_seconds: number | string | null;
  distance_miles: number | string | null;
};

function asNumber(value: number | string | null): number | null {
  if (value === null || value === undefined) return null;
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

function asIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toSet(row: SetRow): Workout["exercises"][number]["sets"][number] {
  return {
    id: row.id,
    reps: asNumber(row.reps),
    weightLbs: asNumber(row.weight_lbs),
    durationSeconds: asNumber(row.duration_seconds),
    distanceMiles: asNumber(row.distance_miles),
  };
}

async function loadWorkouts(owner: string, workoutId?: string): Promise<Workout[]> {
  const workouts = workoutId
    ? await sql<WorkoutRow>(
        `select id, title, workout_date::text as workout_date, notes, created_at, updated_at
         from workouts where owner = $1 and id = $2`,
        [owner, workoutId],
      )
    : await sql<WorkoutRow>(
        `select id, title, workout_date::text as workout_date, notes, created_at, updated_at
         from workouts where owner = $1
         order by workout_date desc, created_at desc
         limit 400`,
        [owner],
      );

  if (workouts.length === 0) return [];

  const ids = workouts.map((row) => row.id);
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
  const exercises = await sql<ExerciseRow>(
    `select id, workout_id, name, kind, muscle_group, sort_order
     from exercises
     where owner = $1 and workout_id in (${placeholders})
     order by sort_order asc`,
    [owner, ...ids],
  );
  const exerciseIds = exercises.map((row) => row.id);
  const sets =
    exerciseIds.length === 0
      ? []
      : await sql<SetRow>(
          `select id, exercise_id, sort_order, reps, weight_lbs, duration_seconds, distance_miles
           from workout_sets
           where owner = $1 and exercise_id in (${exerciseIds.map((_, index) => `$${index + 2}`).join(", ")})
           order by sort_order asc`,
          [owner, ...exerciseIds],
        );

  const setsByExercise = new Map<string, SetRow[]>();
  for (const set of sets) {
    const list = setsByExercise.get(set.exercise_id) ?? [];
    list.push(set);
    setsByExercise.set(set.exercise_id, list);
  }
  const exercisesByWorkout = new Map<string, ExerciseRow[]>();
  for (const exercise of exercises) {
    const list = exercisesByWorkout.get(exercise.workout_id) ?? [];
    list.push(exercise);
    exercisesByWorkout.set(exercise.workout_id, list);
  }

  return workouts.map((row) => ({
    id: row.id,
    title: row.title,
    workoutDate: row.workout_date,
    notes: row.notes,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
    exercises: (exercisesByWorkout.get(row.id) ?? []).map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      kind: exercise.kind === "cardio" ? "cardio" : "strength",
      muscleGroup: exercise.muscle_group,
      sets: (setsByExercise.get(exercise.id) ?? []).map(toSet),
    })),
  }));
}

async function replaceExercises(owner: string, workoutId: string, input: WorkoutInput) {
  await sql(`delete from exercises where owner = $1 and workout_id = $2`, [owner, workoutId]);
  for (const [exerciseIndex, exercise] of input.exercises.entries()) {
    const exerciseId = crypto.randomUUID();
    await sql(
      `insert into exercises (id, workout_id, owner, name, kind, muscle_group, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        exerciseId,
        workoutId,
        owner,
        exercise.name,
        exercise.kind,
        exercise.muscleGroup ?? null,
        exerciseIndex,
      ],
    );
    for (const [setIndex, set] of exercise.sets.entries()) {
      await sql(
        `insert into workout_sets
           (id, exercise_id, owner, sort_order, reps, weight_lbs, duration_seconds, distance_miles)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          crypto.randomUUID(),
          exerciseId,
          owner,
          setIndex,
          set.reps,
          set.weightLbs,
          set.durationSeconds,
          set.distanceMiles,
        ],
      );
    }
  }
}

export async function listWorkouts(owner: string): Promise<Workout[]> {
  return loadWorkouts(owner);
}

export async function getWorkout(owner: string, id: string): Promise<Workout | null> {
  const rows = await loadWorkouts(owner, id);
  return rows[0] ?? null;
}

export async function createWorkout(owner: string, input: WorkoutInput): Promise<Workout> {
  const id = crypto.randomUUID();
  await sql(
    `insert into workouts (id, owner, title, workout_date, notes)
     values ($1, $2, $3, $4, $5)`,
    [id, owner, input.title, input.workoutDate, input.notes],
  );
  await replaceExercises(owner, id, input);
  const workout = await getWorkout(owner, id);
  if (!workout) throw new Error("Workout was not saved.");
  return workout;
}

const dayUpsertLocks = new Map<string, Promise<void>>();

async function withDayUpsertLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = dayUpsertLocks.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  dayUpsertLocks.set(
    key,
    previous.then(() => current).catch(() => current),
  );
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function findLatestWorkoutForDay(
  owner: string,
  title: string,
  workoutDate: string,
): Promise<Workout | null> {
  const rows = await sql<{ id: string }>(
    `select id from workouts
     where owner = $1 and lower(title) = lower($2) and workout_date = $3::date
     order by updated_at desc, created_at desc
     limit 1`,
    [owner, title, workoutDate],
  );
  if (!rows[0]) return null;
  return getWorkout(owner, rows[0].id);
}

export async function upsertDayWorkout(owner: string, input: WorkoutInput): Promise<Workout> {
  const key = `${owner}|${input.workoutDate}|${input.title.trim().toLowerCase()}`;
  return withDayUpsertLock(key, async () => {
    const existing = await findLatestWorkoutForDay(owner, input.title, input.workoutDate);
    if (existing) {
      const updated = await updateWorkout(owner, existing.id, input);
      if (updated) return updated;
    }
    return createWorkout(owner, input);
  });
}

export async function updateWorkout(
  owner: string,
  id: string,
  input: WorkoutInput,
): Promise<Workout | null> {
  const existing = await sql<{ id: string }>(
    `select id from workouts where owner = $1 and id = $2`,
    [owner, id],
  );
  if (existing.length === 0) return null;
  await sql(
    `update workouts
     set title = $3, workout_date = $4, notes = $5, updated_at = now()
     where owner = $1 and id = $2`,
    [owner, id, input.title, input.workoutDate, input.notes],
  );
  await replaceExercises(owner, id, input);
  return getWorkout(owner, id);
}

export async function deleteWorkout(owner: string, id: string): Promise<boolean> {
  const existing = await sql<{ id: string }>(
    `select id from workouts where owner = $1 and id = $2`,
    [owner, id],
  );
  if (existing.length === 0) return false;
  await sql(`delete from exercises where owner = $1 and workout_id = $2`, [owner, id]);
  await sql(`delete from workouts where owner = $1 and id = $2`, [owner, id]);
  return true;
}

export async function recentExercises(owner: string): Promise<RecentExercise[]> {
  const workouts = await listWorkouts(owner);
  const seen = new Set<string>();
  const recent: RecentExercise[] = [];
  for (const workout of workouts) {
    for (const exercise of [...workout.exercises].reverse()) {
      const key = exercise.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const last = exercise.sets[exercise.sets.length - 1];
      recent.push({
        name: exercise.name,
        kind: exercise.kind,
        lastSet: {
          reps: last?.reps ?? null,
          weightLbs: last?.weightLbs ?? null,
          durationSeconds: last?.durationSeconds ?? null,
          distanceMiles: last?.distanceMiles ?? null,
        },
      });
      if (recent.length >= 200) return recent;
    }
  }
  return recent;
}

function setScore(kind: ExerciseKind, set: SetInput): number | null {
  if (kind === "cardio") {
    if (set.distanceMiles && set.distanceMiles > 0) return set.distanceMiles;
    if (set.durationSeconds && set.durationSeconds > 0) return set.durationSeconds;
    return null;
  }
  const weight = set.weightLbs ?? 0;
  const reps = set.reps ?? 0;
  if (weight > 0 && reps > 0) return weight * (1 + reps / 30);
  if (weight > 0) return weight;
  if (reps > 0) return reps;
  return null;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function statusFromChange(changePct: number | null, sessions: number): ProgressStatus {
  if (sessions <= 0) return "none";
  if (sessions === 1 || changePct === null) return "baseline";
  if (changePct > 1.5) return "progressing";
  if (changePct < -1.5) return "declining";
  return "plateaued";
}

function changeFromHistory(history: { value: number }[]): number | null {
  if (history.length < 2) return null;
  const previous = history[history.length - 2]?.value ?? 0;
  const latest = history[history.length - 1]?.value ?? 0;
  if (previous <= 0) return null;
  return roundPct(((latest - previous) / previous) * 100);
}

export async function progressSummary(owner: string, today: string): Promise<ProgressSummary> {
  const safeToday = isIsoDate(today) ? today : new Date().toISOString().slice(0, 10);
  const workouts = await listWorkouts(owner);
  const splits = await listSplits(owner);
  const activeSplit = splits.find((split) => split.isActive) ?? null;
  const weeklyRecap: WeeklyRecap = buildWeeklyRecap(workouts, activeSplit, safeToday);
  const weekStart = mondayOfWeek(safeToday);
  const weekEnd = addDays(weekStart, 6);
  const workoutsThisWeek = workouts.filter(
    (workout) => workout.workoutDate >= weekStart && workout.workoutDate <= weekEnd,
  ).length;

  const dates = [...new Set(workouts.map((workout) => workout.workoutDate))].sort().reverse();
  let currentStreak = 0;
  if (dates.includes(safeToday) || dates.includes(addDays(safeToday, -1))) {
    let cursor = dates.includes(safeToday) ? safeToday : addDays(safeToday, -1);
    const dateSet = new Set(dates);
    while (dateSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }
  }

  const byName = new Map<string, ExerciseProgress>();
  for (const workout of [...workouts].reverse()) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.toLowerCase();
      const current = byName.get(key) ?? {
        name: exercise.name,
        kind: exercise.kind,
        muscleGroup: muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup),
        sessions: 0,
        bestWeightLbs: null,
        bestReps: null,
        bestDurationSeconds: null,
        bestDistanceMiles: null,
        lastDate: workout.workoutDate,
        changePct: null,
        status: "none" as ProgressStatus,
        history: [],
      };
      current.sessions += 1;
      current.lastDate = workout.workoutDate;
      current.kind = exercise.kind;
      let sessionBest: number | null = null;
      for (const set of exercise.sets) {
        if (exercise.kind === "strength") {
          if (set.weightLbs !== null && (current.bestWeightLbs === null || set.weightLbs > current.bestWeightLbs)) {
            current.bestWeightLbs = set.weightLbs;
            current.bestReps = set.reps;
          } else if (
            set.weightLbs !== null &&
            set.weightLbs === current.bestWeightLbs &&
            set.reps !== null &&
            (current.bestReps === null || set.reps > current.bestReps)
          ) {
            current.bestReps = set.reps;
          }
          if (
            (current.bestWeightLbs === null || current.bestWeightLbs === 0) &&
            set.reps !== null &&
            (current.bestReps === null || set.reps > current.bestReps)
          ) {
            current.bestReps = set.reps;
          }
        } else {
          if (
            set.durationSeconds !== null &&
            (current.bestDurationSeconds === null || set.durationSeconds > current.bestDurationSeconds)
          ) {
            current.bestDurationSeconds = set.durationSeconds;
          }
          if (
            set.distanceMiles !== null &&
            (current.bestDistanceMiles === null || set.distanceMiles > current.bestDistanceMiles)
          ) {
            current.bestDistanceMiles = set.distanceMiles;
          }
        }
        const score = setScore(exercise.kind, set);
        if (score !== null && (sessionBest === null || score > sessionBest)) sessionBest = score;
      }
      if (sessionBest !== null) {
        current.history.push({ date: workout.workoutDate, value: sessionBest });
      }
      byName.set(key, current);
    }
  }

  const exercises = [...byName.values()]
    .map((exercise) => {
      const history = exercise.history.slice(-8);
      const changePct = changeFromHistory(history);
      return {
        ...exercise,
        history,
        changePct,
        status: statusFromChange(changePct, exercise.sessions),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));

  const grouped = new Map<string, ExerciseProgress[]>();
  for (const exercise of exercises) {
    const list = grouped.get(exercise.muscleGroup) ?? [];
    list.push(exercise);
    grouped.set(exercise.muscleGroup, list);
  }

  const muscleGroups: MuscleGroupProgress[] = [];
  for (const name of MUSCLE_GROUPS) {
    muscleGroups.push(summarizeGroup(name, grouped.get(name) ?? []));
  }
  const other = grouped.get("Other / Cardio") ?? [];
  if (other.length > 0) muscleGroups.push(summarizeGroup("Other / Cardio", other));
  const unknown = grouped.get("Other") ?? [];
  if (unknown.length > 0) muscleGroups.push(summarizeGroup("Other", unknown));

  return {
    workoutsThisWeek,
    totalWorkouts: workouts.length,
    currentStreak,
    exercises,
    muscleGroups,
    weeklyRecap,
  };
}

function summarizeGroup(name: string, exercises: ExerciseProgress[]): MuscleGroupProgress {
  const comparable = exercises.filter((exercise) => exercise.changePct !== null);
  const changePct =
    comparable.length === 0
      ? null
      : roundPct(comparable.reduce((sum, exercise) => sum + (exercise.changePct ?? 0), 0) / comparable.length);
  const sessions = exercises.reduce((max, exercise) => Math.max(max, exercise.sessions), 0);
  return {
    name,
    changePct,
    status: exercises.length === 0 ? "none" : statusFromChange(changePct, comparable.length > 0 ? 2 : sessions),
    exercises: [...exercises].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
