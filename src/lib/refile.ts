import { sql } from "./db";
import { inferredMuscleForDay, isMuscleGroup, isSingleArmExtension } from "./muscles";
import { rememberedMuscleGroups } from "./saved-names";
import { listSplits } from "./splits";

type ExerciseRefileRow = {
  id: string;
  name: string;
  kind: string;
  muscle_group: string | null;
  workout_title: string;
  weight_lbs: number | string | null;
  reps: number | string | null;
};

export async function refileOwnerExercises(owner: string): Promise<number> {
  const remembered = await rememberedMuscleGroups(owner);
  const splits = await listSplits(owner);
  const dayNames = splits.flatMap((split) => split.days.map((day) => day.name));
  const rows = await sql<ExerciseRefileRow>(
    `select e.id, e.name, e.kind, e.muscle_group, w.title as workout_title,
            max(s.weight_lbs) as weight_lbs,
            max(s.reps) as reps
     from exercises e
     join workouts w on w.id = e.workout_id and w.owner = e.owner
     left join workout_sets s on s.exercise_id = e.id and s.owner = e.owner
     where e.owner = $1
     group by e.id, e.name, e.kind, e.muscle_group, w.title`,
    [owner],
  );

  let changed = 0;
  for (const row of rows) {
    const rememberedGroup = remembered.get(row.name.trim().toLowerCase()) ?? row.muscle_group;
    const dayName =
      dayNames.find((name) => name.trim().toLowerCase() === row.workout_title.trim().toLowerCase()) ??
      row.workout_title;
    const classified = isSingleArmExtension(row.name)
      ? "Triceps"
      : inferredMuscleForDay(row.name, row.kind, rememberedGroup, dayName);
    const hasLiftNumbers = Number(row.weight_lbs ?? 0) > 0 || Number(row.reps ?? 0) > 0;
    const nextKind =
      classified && classified !== "Other / Cardio" && (hasLiftNumbers || isSingleArmExtension(row.name))
        ? "strength"
        : row.kind === "cardio"
          ? "cardio"
          : "strength";
    const nextGroup = classified ?? (isMuscleGroup(rememberedGroup) ? rememberedGroup : null);
    if (!nextGroup) continue;
    if (row.kind === nextKind && row.muscle_group === nextGroup) continue;
    await sql(`update exercises set kind = $3, muscle_group = $4 where owner = $1 and id = $2`, [
      owner,
      row.id,
      nextKind,
      nextGroup,
    ]);
    changed += 1;
  }

  const splitRows = await sql<{ id: string; name: string; kind: string; muscle_group: string | null; day_name: string }>(
    `select e.id, e.name, e.kind, e.muscle_group, d.name as day_name
     from split_exercises e
     join split_days d on d.id = e.day_id and d.owner = e.owner
     where e.owner = $1`,
    [owner],
  );
  for (const row of splitRows) {
    const rememberedGroup = remembered.get(row.name.trim().toLowerCase()) ?? row.muscle_group;
    const nextGroup = isSingleArmExtension(row.name)
      ? "Triceps"
      : inferredMuscleForDay(row.name, row.kind, rememberedGroup, row.day_name);
    if (!nextGroup || row.muscle_group === nextGroup) continue;
    await sql(`update split_exercises set muscle_group = $3 where owner = $1 and id = $2`, [
      owner,
      row.id,
      nextGroup,
    ]);
    if (isSingleArmExtension(row.name) && row.kind !== "strength") {
      await sql(`update split_exercises set kind = 'strength' where owner = $1 and id = $2`, [owner, row.id]);
    }
  }

  const savedRows = await sql<{ id: string; name: string; kind: string; muscle_group: string | null }>(
    `select id, name, kind, muscle_group from saved_exercises where owner = $1`,
    [owner],
  );
  for (const row of savedRows) {
    if (!isSingleArmExtension(row.name)) continue;
    if (row.muscle_group === "Triceps" && row.kind === "strength") continue;
    await sql(`update saved_exercises set kind = 'strength', muscle_group = 'Triceps' where owner = $1 and id = $2`, [
      owner,
      row.id,
    ]);
  }

  return changed;
}
