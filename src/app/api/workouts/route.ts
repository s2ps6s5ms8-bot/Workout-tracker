import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { refileOwnerExercises } from "@/lib/refile";
import { rememberWorkoutNames } from "@/lib/saved-names";
import { applyLoggedProgressToSplits } from "@/lib/splits";
import { isSingleArmExtension, stampMuscleGroup } from "@/lib/muscles";
import { parseWorkoutInput } from "@/lib/validate";
import type { WorkoutInput } from "@/lib/types";
import { liveSaveAllowed, todayLocalIso } from "@/lib/dates";
import { createWorkout, listWorkouts, upsertDayWorkout } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function stampWorkout(input: WorkoutInput): WorkoutInput {
  return {
    ...input,
    exercises: input.exercises.map((exercise) => ({
      ...exercise,
      kind: isSingleArmExtension(exercise.name) ? "strength" : exercise.kind,
      muscleGroup:
        stampMuscleGroup(exercise.name, exercise.kind, exercise.muscleGroup, input.title) ??
        exercise.muscleGroup ??
        null,
    })),
  };
}

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const owner = ownerKey(identity);
  await refileOwnerExercises(owner);
  const workouts = await listWorkouts(owner);
  return json({ workouts });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  const parsed = parseWorkoutInput(body);
  if ("error" in parsed) return error(parsed.error, 400);
  const stamped = stampWorkout(parsed);
  const owner = ownerKey(identity);
  const upsertSameDay =
    Boolean(body) &&
    typeof body === "object" &&
    (body as { upsertSameDay?: unknown }).upsertSameDay === true;
  const liveSession =
    upsertSameDay ||
    (Boolean(body) && typeof body === "object" && (body as { liveSession?: unknown }).liveSession === true);
  if (liveSession && !liveSaveAllowed(stamped.workoutDate, todayLocalIso())) {
    return error("That workout is for another day.", 409);
  }
  const workout = upsertSameDay
    ? await upsertDayWorkout(owner, stamped)
    : await createWorkout(owner, stamped);
  await rememberWorkoutNames(owner, stamped);
  await applyLoggedProgressToSplits(owner, stamped.exercises);
  return json({ workout }, upsertSameDay ? 200 : 201);
}
