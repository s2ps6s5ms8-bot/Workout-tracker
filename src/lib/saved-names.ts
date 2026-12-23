import { sql } from "./db";
import {
  isLibraryExercise,
  isLibraryTitle,
  normalizeName,
} from "./library";
import type { ExerciseKind, WorkoutInput } from "./types";

export type SavedExercise = {
  name: string;
  kind: ExerciseKind;
};

export async function listSavedExercises(owner: string): Promise<SavedExercise[]> {
  const rows = await sql<{ name: string; kind: string }>(
    `select name, kind from saved_exercises where owner = $1 order by created_at desc, name asc`,
    [owner],
  );
  return rows.map((row) => ({
    name: row.name,
    kind: row.kind === "cardio" ? "cardio" : "strength",
  }));
}

export async function listSavedTitles(owner: string): Promise<string[]> {
  const rows = await sql<{ title: string }>(
    `select title from saved_titles where owner = $1 order by created_at desc, title asc`,
    [owner],
  );
  return rows.map((row) => row.title);
}

async function rememberExercise(owner: string, name: string, kind: ExerciseKind) {
  const clean = normalizeName(name);
  if (!clean || isLibraryExercise(clean)) return;
  const existing = await sql<{ id: string }>(
    `select id from saved_exercises where owner = $1 and lower(name) = lower($2)`,
    [owner, clean],
  );
  if (existing.length > 0) {
    await sql(`update saved_exercises set kind = $3 where owner = $1 and lower(name) = lower($2)`, [
      owner,
      clean,
      kind,
    ]);
    return;
  }
  await sql(`insert into saved_exercises (id, owner, name, kind) values ($1, $2, $3, $4)`, [
    crypto.randomUUID(),
    owner,
    clean,
    kind,
  ]);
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
    await rememberExercise(owner, exercise.name, exercise.kind);
  }
}
