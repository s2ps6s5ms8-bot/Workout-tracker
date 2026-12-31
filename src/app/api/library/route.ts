import { json, ownerKey, requireViewer } from "@/lib/http";
import { EXERCISE_LIBRARY, WORKOUT_LIBRARY } from "@/lib/library";
import { refileOwnerExercises } from "@/lib/refile";
import { listSavedExercises, listSavedTitles } from "@/lib/saved-names";
import { recentExercises } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const owner = ownerKey(identity);
  await refileOwnerExercises(owner);
  const [savedExercises, savedTitles, recent] = await Promise.all([
    listSavedExercises(owner),
    listSavedTitles(owner),
    recentExercises(owner),
  ]);
  return json({
    workoutTitles: WORKOUT_LIBRARY,
    exercises: EXERCISE_LIBRARY,
    savedExercises,
    savedTitles,
    recent,
  });
}
