import { sql } from "./db";
import type {
  ExerciseProgress,
  MuscleGroupProgress,
  ProgressStatus,
  ProgressSummary,
  RecentExercise,
  WeeklyRecap,
  Workout,
  WorkoutInput,
} from "./types";
import { addDays, isIsoDate, mondayOfWeek } from "./dates";
import { MUSCLE_GROUPS, muscleGroupFor } from "./muscles";
import {
  activeSplitExerciseNames,
  compareTopSets,
  graphSeries,
  statusFromCompare,
  topWorkingSet,
  type TopSet,
} from "./progression";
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
        muscleGroup: exercise.muscleGroup ?? null,
        lastSet: {
          reps: last?.reps ?? null,
          weightLbs: last?.weightLbs ?? null,
          durationSeconds: last?.durationSeconds ?? null,
          distanceMiles: last?.distanceMiles ?? null,
        },
        lastSets: exercise.sets.map((set) => ({
          reps: set.reps,
          weightLbs: set.weightLbs,
          durationSeconds: set.durationSeconds,
          distanceMiles: set.distanceMiles,
        })),
      });
      if (recent.length >= 200) return recent;
    }
  }
  return recent;
}

function formatTop(kind: ExerciseProgress["kind"], top: TopSet): string {
  if (kind === "cardio") {
    if (top.distanceMiles && top.distanceMiles > 0) return `${top.distanceMiles} mi`;
    if (top.durationSeconds && top.durationSeconds > 0) return `${Math.round(top.durationSeconds / 60)} min`;
    return "logged";
  }
  if (top.weightLbs && top.weightLbs > 0) {
    return top.reps ? `${top.weightLbs}×${top.reps}` : `${top.weightLbs} lb`;
  }
  if (top.reps) return `${top.reps} reps`;
  return "logged";
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function statusFromGroupChange(changePct: number | null, sessions: number): ProgressStatus {
  if (sessions <= 0) return "none";
  if (sessions === 1 || changePct === null) return "baseline";
  if (changePct > 0) return "progressing";
  if (changePct < 0) return "declining";
  return "plateaued";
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

  const currentNames = activeSplitExerciseNames(activeSplit);
  const byName = new Map<string, ExerciseProgress & { tops: TopSet[] }>();
  for (const workout of [...workouts].reverse()) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.toLowerCase();
      if (currentNames && !currentNames.has(key)) continue;
      const current = byName.get(key) ?? {
        name: exercise.name,
        kind: exercise.kind,
        muscleGroup: muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, workout.title) ?? "",
        sessions: 0,
        bestWeightLbs: null,
        bestReps: null,
        bestDurationSeconds: null,
        bestDistanceMiles: null,
        lastDate: workout.workoutDate,
        changePct: null,
        status: "none" as ProgressStatus,
        history: [],
        tops: [],
      };
      current.sessions += 1;
      current.lastDate = workout.workoutDate;
      current.kind = exercise.kind;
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
      }
      const top = topWorkingSet(exercise.kind, exercise.sets);
      if (top) {
        current.tops.push(top);
        current.history.push({ date: workout.workoutDate, value: 0, label: formatTop(exercise.kind, top) });
      }
      byName.set(key, current);
    }
  }

  const exercises = [...byName.values()]
    .map((exercise) => {
      const tops = exercise.tops.slice(-8);
      const dates = exercise.history.slice(-8);
      const series = graphSeries(exercise.kind, tops);
      const history = dates.map((point, index) => ({
        date: point.date,
        value: series[index] ?? 100,
        label: point.label,
      }));
      const compare =
        tops.length >= 2 ? compareTopSets(exercise.kind, tops[tops.length - 1], tops[tops.length - 2]) : null;
      return {
        name: exercise.name,
        kind: exercise.kind,
        muscleGroup: exercise.muscleGroup,
        sessions: exercise.sessions,
        bestWeightLbs: exercise.bestWeightLbs,
        bestReps: exercise.bestReps,
        bestDurationSeconds: exercise.bestDurationSeconds,
        bestDistanceMiles: exercise.bestDistanceMiles,
        lastDate: exercise.lastDate,
        history,
        changePct: compare?.changePct ?? null,
        status: statusFromCompare(compare, exercise.sessions),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));

  const grouped = new Map<string, ExerciseProgress[]>();
  for (const exercise of exercises) {
    if (!exercise.muscleGroup || exercise.muscleGroup === "Other") continue;
    const list = grouped.get(exercise.muscleGroup) ?? [];
    list.push(exercise);
    grouped.set(exercise.muscleGroup, list);
  }

  const muscleGroups: MuscleGroupProgress[] = [];
  for (const name of MUSCLE_GROUPS) {
    muscleGroups.push(summarizeGroup(name, grouped.get(name) ?? []));
  }
  const cardio = grouped.get("Other / Cardio") ?? [];
  if (cardio.length > 0) muscleGroups.push(summarizeGroup("Cardio", cardio));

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
    status: exercises.length === 0 ? "none" : statusFromGroupChange(changePct, comparable.length > 0 ? 2 : sessions),
    exercises: [...exercises].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
