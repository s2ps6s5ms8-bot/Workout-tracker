import { sql } from "./db";
import { classifyMuscle } from "./muscles";
import { rememberedMuscleGroups } from "./saved-names";

type ExerciseRefileRow = {
  id: string;
  name: string;
  kind: string;
  muscle_group: string | null;
  weight_lbs: number | string | null;
  reps: number | string | null;
};

export async function refileOwnerExercises(owner: string): Promise<void> {
  const remembered = await rememberedMuscleGroups(owner);
  const rows = await sql<ExerciseRefileRow>(
    `select e.id, e.name, e.kind, e.muscle_group,
            max(s.weight_lbs) as weight_lbs,
            max(s.reps) as reps
     from exercises e
     left join workout_sets s on s.exercise_id = e.id and s.owner = e.owner
     where e.owner = $1
     group by e.id, e.name, e.kind, e.muscle_group`,
    [owner],
  );

  for (const row of rows) {
    const rememberedGroup = remembered.get(row.name.trim().toLowerCase()) ?? row.muscle_group;
    const classified = classifyMuscle(row.name, row.kind, rememberedGroup);
    const hasLiftNumbers = Number(row.weight_lbs ?? 0) > 0 || Number(row.reps ?? 0) > 0;
    const nextKind =
      classified && classified !== "Other / Cardio" && classified !== "Other" && hasLiftNumbers
        ? "strength"
        : row.kind === "cardio"
          ? "cardio"
          : "strength";
    const nextGroup = classified ?? rememberedGroup ?? (nextKind === "cardio" ? "Other / Cardio" : "Other");
    if (row.kind === nextKind && row.muscle_group === nextGroup) continue;
    await sql(
      `update exercises set kind = $3, muscle_group = $4 where owner = $1 and id = $2`,
      [owner, row.id, nextKind, nextGroup],
    );
  }
}
