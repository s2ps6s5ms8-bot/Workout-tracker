import { sql } from "./db";
import {
  isLibraryExercise,
  isLibraryTitle,
  normalizeName,
} from "./library";
import { classifyMuscle, isMuscleGroup } from "./muscles";
import type { ExerciseKind, WorkoutInput } from "./types";

export type SavedExercise = {
  name: string;
  kind: ExerciseKind;
  muscleGroup: string | null;
};

export async function listSavedExercises(owner: string): Promise<SavedExercise[]> {
  const rows = await sql<{ name: string; kind: string; muscle_group: string | null }>(
    `select name, kind, muscle_group from saved_exercises where owner = $1 order by created_at desc, name asc`,
    [owner],
  );
  return rows.map((row) => ({
    name: row.name,
    kind: row.kind === "cardio" ? "cardio" : "strength",
    muscleGroup: row.muscle_group,
  }));
}

export async function listSavedTitles(owner: string): Promise<string[]> {
  const rows = await sql<{ title: string }>(
    `select title from saved_titles where owner = $1 order by created_at desc, title asc`,
    [owner],
  );
  return rows.map((row) => row.title);
}

export async function rememberedMuscleGroups(owner: string): Promise<Map<string, string>> {
  const rows = await sql<{ name: string; muscle_group: string | null }>(
    `select name, muscle_group from saved_exercises where owner = $1 and muscle_group is not null`,
    [owner],
  );
  return new Map(
    rows
      .filter((row) => isMuscleGroup(row.muscle_group))
      .map((row) => [row.name.trim().toLowerCase(), row.muscle_group as string]),
  );
}

async function rememberExercise(
  owner: string,
  name: string,
  kind: ExerciseKind,
  muscleGroup?: string | null,
) {
  const clean = normalizeName(name);
  if (!clean) return;
  const classified = classifyMuscle(clean, kind, muscleGroup);
  const group = isMuscleGroup(muscleGroup) ? muscleGroup : classified;
  if (isLibraryExercise(clean) && !muscleGroup) return;
  const existing = await sql<{ id: string }>(
    `select id from saved_exercises where owner = $1 and lower(name) = lower($2)`,
    [owner, clean],
  );
  if (existing.length > 0) {
    await sql(
      `update saved_exercises set kind = $3, muscle_group = coalesce($4, muscle_group) where owner = $1 and lower(name) = lower($2)`,
      [owner, clean, kind, group],
    );
    return;
  }
  if (isLibraryExercise(clean) && !muscleGroup) return;
  await sql(
    `insert into saved_exercises (id, owner, name, kind, muscle_group) values ($1, $2, $3, $4, $5)`,
    [crypto.randomUUID(), owner, clean, kind, group],
  );
}

async function rememberTitle(owner: string, title: string) {
  const clean = normalizeName(title);
  if (!clean || isLibraryTitle(clean)) return;
  const existing = await sql<{ id: string }>(
    `select id from saved_titles where owner = $1 and lower(title) = lower($2)`,
    [owner, clean],
  );
  if (existing.length > 0) return;
  await sql(`insert into saved_titles (id, owner, title) values ($1, $2, $3)`, [
    crypto.randomUUID(),
    owner,
    clean,
  ]);
}

export async function rememberWorkoutNames(owner: string, input: WorkoutInput) {
  await rememberTitle(owner, input.title);
  for (const exercise of input.exercises) {
    await rememberExercise(owner, exercise.name, exercise.kind, exercise.muscleGroup);
  }
}

export async function rememberMuscleGroup(
  owner: string,
  name: string,
  kind: ExerciseKind,
  muscleGroup: string,
) {
  if (!isMuscleGroup(muscleGroup)) return;
  await rememberExercise(owner, name, kind, muscleGroup);
}
