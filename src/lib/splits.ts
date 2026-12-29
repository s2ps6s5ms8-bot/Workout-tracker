import { sql } from "./db";
import type { ExerciseKind, Split, SplitInput } from "./types";
import { normalizeWeekdays } from "./weekdays";

type SplitRow = {
  id: string;
  name: string;
  is_active: boolean | string | number;
  created_at: string | Date;
  updated_at: string | Date;
};

type DayRow = {
  id: string;
  split_id: string;
  name: string;
  sort_order: number;
  weekdays: number[] | string | null;
};

type ExerciseRow = {
  id: string;
  day_id: string;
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

function asBool(value: boolean | string | number): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

async function loadSplits(owner: string, splitId?: string): Promise<Split[]> {
  const splits = splitId
    ? await sql<SplitRow>(
        `select id, name, is_active, created_at, updated_at
         from splits where owner = $1 and id = $2`,
        [owner, splitId],
      )
    : await sql<SplitRow>(
        `select id, name, is_active, created_at, updated_at
         from splits where owner = $1
         order by is_active desc, updated_at desc`,
        [owner],
      );
  if (splits.length === 0) return [];

  const splitIds = splits.map((row) => row.id);
  const days = await sql<DayRow>(
    `select id, split_id, name, sort_order, weekdays
     from split_days
     where owner = $1 and split_id in (${splitIds.map((_, index) => `$${index + 2}`).join(", ")})
     order by sort_order asc`,
    [owner, ...splitIds],
  );
  const dayIds = days.map((row) => row.id);
  const exercises =
    dayIds.length === 0
      ? []
      : await sql<ExerciseRow>(
          `select id, day_id, name, kind, muscle_group, sort_order
           from split_exercises
           where owner = $1 and day_id in (${dayIds.map((_, index) => `$${index + 2}`).join(", ")})
           order by sort_order asc`,
          [owner, ...dayIds],
        );
  const exerciseIds = exercises.map((row) => row.id);
  const sets =
    exerciseIds.length === 0
      ? []
      : await sql<SetRow>(
          `select id, exercise_id, sort_order, reps, weight_lbs, duration_seconds, distance_miles
           from split_sets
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
  const exercisesByDay = new Map<string, ExerciseRow[]>();
  for (const exercise of exercises) {
    const list = exercisesByDay.get(exercise.day_id) ?? [];
    list.push(exercise);
    exercisesByDay.set(exercise.day_id, list);
  }
  const daysBySplit = new Map<string, DayRow[]>();
  for (const day of days) {
    const list = daysBySplit.get(day.split_id) ?? [];
    list.push(day);
    daysBySplit.set(day.split_id, list);
  }

  return splits.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: asBool(row.is_active),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
    days: (daysBySplit.get(row.id) ?? []).map((day) => ({
      id: day.id,
      name: day.name,
      weekdays: normalizeWeekdays(day.weekdays),
      exercises: (exercisesByDay.get(day.id) ?? []).map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        kind: (exercise.kind === "cardio" ? "cardio" : "strength") as ExerciseKind,
        muscleGroup: exercise.muscle_group,
        sets: (setsByExercise.get(exercise.id) ?? []).map((set) => ({
          id: set.id,
          reps: asNumber(set.reps),
          weightLbs: asNumber(set.weight_lbs),
          durationSeconds: asNumber(set.duration_seconds),
          distanceMiles: asNumber(set.distance_miles),
        })),
      })),
    })),
  }));
}

async function replaceDays(owner: string, splitId: string, input: SplitInput) {
  await sql(`delete from split_days where owner = $1 and split_id = $2`, [owner, splitId]);
  for (const [dayIndex, day] of input.days.entries()) {
    const dayId = crypto.randomUUID();
    await sql(
      `insert into split_days (id, split_id, owner, name, sort_order, weekdays)
       values ($1, $2, $3, $4, $5, $6)`,
      [dayId, splitId, owner, day.name, dayIndex, normalizeWeekdays(day.weekdays)],
    );
    for (const [exerciseIndex, exercise] of day.exercises.entries()) {
      const exerciseId = crypto.randomUUID();
      await sql(
        `insert into split_exercises (id, day_id, owner, name, kind, muscle_group, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          exerciseId,
          dayId,
          owner,
          exercise.name,
          exercise.kind,
          exercise.muscleGroup ?? null,
          exerciseIndex,
        ],
      );
      for (const [setIndex, set] of exercise.sets.entries()) {
        await sql(
          `insert into split_sets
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
}

export async function listSplits(owner: string): Promise<Split[]> {
  return loadSplits(owner);
}

export async function getSplit(owner: string, id: string): Promise<Split | null> {
  const rows = await loadSplits(owner, id);
  return rows[0] ?? null;
}

export async function createSplit(owner: string, input: SplitInput, activate = true): Promise<Split> {
  const id = crypto.randomUUID();
  if (activate) {
    await sql(`update splits set is_active = false where owner = $1`, [owner]);
  }
  await sql(
    `insert into splits (id, owner, name, is_active) values ($1, $2, $3, $4)`,
    [id, owner, input.name, activate],
  );
  await replaceDays(owner, id, input);
  const split = await getSplit(owner, id);
  if (!split) throw new Error("Split was not saved.");
  return split;
}

export async function updateSplit(owner: string, id: string, input: SplitInput): Promise<Split | null> {
  const existing = await sql<{ id: string }>(
    `select id from splits where owner = $1 and id = $2`,
    [owner, id],
  );
  if (existing.length === 0) return null;
  await sql(
    `update splits set name = $3, updated_at = now() where owner = $1 and id = $2`,
    [owner, id, input.name],
  );
  await replaceDays(owner, id, input);
  return getSplit(owner, id);
}

export async function updateSplitWeekdays(
  owner: string,
  id: string,
  days: { id: string; weekdays: number[] }[],
): Promise<Split | null> {
  const existing = await getSplit(owner, id);
  if (!existing) return null;
  const allowed = new Set(existing.days.map((day) => day.id));
  for (const day of days) {
    if (!allowed.has(day.id)) continue;
    await sql(
      `update split_days set weekdays = $4 where owner = $1 and split_id = $2 and id = $3`,
      [owner, id, day.id, normalizeWeekdays(day.weekdays)],
    );
  }
  await sql(`update splits set updated_at = now() where owner = $1 and id = $2`, [owner, id]);
  return getSplit(owner, id);
}

function isPr(
  current: { reps: number | null; weightLbs: number | null },
  logged: { reps: number | null; weightLbs: number | null },
): boolean {
  const currentWeight = current.weightLbs ?? 0;
  const loggedWeight = logged.weightLbs ?? 0;
  const currentReps = current.reps ?? 0;
  const loggedReps = logged.reps ?? 0;
  if (loggedWeight > currentWeight) return true;
  return loggedWeight === currentWeight && loggedReps > currentReps;
}

export async function applyLoggedProgressToSplits(
  owner: string,
  exercises: { name: string; kind: string; sets: { reps: number | null; weightLbs: number | null; durationSeconds: number | null; distanceMiles: number | null }[] }[],
): Promise<void> {
  const splits = await listSplits(owner);
  for (const split of splits) {
    for (const day of split.days) {
      for (const exercise of day.exercises) {
        const logged = exercises.find(
          (item) => item.name.trim().toLowerCase() === exercise.name.trim().toLowerCase(),
        );
        if (!logged) continue;
        for (const [index, set] of exercise.sets.entries()) {
          const source = logged.sets[index] ?? logged.sets[logged.sets.length - 1];
          if (!source) continue;
          if (exercise.kind === "cardio" || logged.kind === "cardio") {
            const nextDuration =
              (source.durationSeconds ?? 0) > (set.durationSeconds ?? 0)
                ? source.durationSeconds
                : set.durationSeconds;
            const nextDistance =
              (source.distanceMiles ?? 0) > (set.distanceMiles ?? 0)
                ? source.distanceMiles
                : set.distanceMiles;
            if (nextDuration === set.durationSeconds && nextDistance === set.distanceMiles) continue;
            await sql(
              `update split_sets
               set duration_seconds = $3, distance_miles = $4
               where owner = $1 and id = $2`,
              [owner, set.id, nextDuration, nextDistance],
            );
            continue;
          }
          if (!isPr(set, source)) continue;
          await sql(
            `update split_sets
             set reps = $3, weight_lbs = $4
             where owner = $1 and id = $2`,
            [owner, set.id, source.reps, source.weightLbs],
          );
        }
      }
    }
  }
}

export async function reorderDayExercises(
  owner: string,
  splitId: string,
  dayId: string,
  orderedNames: string[],
): Promise<Split | null> {
  const split = await getSplit(owner, splitId);
  const day = split?.days.find((item) => item.id === dayId);
  if (!split || !day) return null;
  const remaining = [...day.exercises];
  const ordered = [];
  for (const name of orderedNames) {
    const index = remaining.findIndex(
      (exercise) => exercise.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (index < 0) continue;
    ordered.push(remaining.splice(index, 1)[0]);
  }
  ordered.push(...remaining);
  for (const [index, exercise] of ordered.entries()) {
    await sql(
      `update split_exercises set sort_order = $3 where owner = $1 and id = $2`,
      [owner, exercise.id, index],
    );
  }
  await sql(`update splits set updated_at = now() where owner = $1 and id = $2`, [owner, splitId]);
  return getSplit(owner, splitId);
}

export async function activateSplit(owner: string, id: string): Promise<Split | null> {
  const existing = await getSplit(owner, id);
  if (!existing) return null;
  await sql(`update splits set is_active = false where owner = $1`, [owner]);
  await sql(
    `update splits set is_active = true, updated_at = now() where owner = $1 and id = $2`,
    [owner, id],
  );
  return getSplit(owner, id);
}

export async function deleteSplit(owner: string, id: string): Promise<boolean> {
  const existing = await sql<{ id: string; is_active: boolean | string | number }>(
    `select id, is_active from splits where owner = $1 and id = $2`,
    [owner, id],
  );
  if (existing.length === 0) return false;
  await sql(`delete from split_days where owner = $1 and split_id = $2`, [owner, id]);
  await sql(`delete from splits where owner = $1 and id = $2`, [owner, id]);
  if (asBool(existing[0].is_active)) {
    const next = await sql<{ id: string }>(
      `select id from splits where owner = $1 order by updated_at desc limit 1`,
      [owner],
    );
    if (next[0]) {
      await sql(`update splits set is_active = true where owner = $1 and id = $2`, [owner, next[0].id]);
    }
  }
  return true;
}
