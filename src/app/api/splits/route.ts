import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { refileOwnerExercises } from "@/lib/refile";
import { rememberWorkoutNames } from "@/lib/saved-names";
import { createSplit, listSplits } from "@/lib/splits";
import { stampSplitMuscles } from "@/lib/muscles";
import { parseSplitInput } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const owner = ownerKey(identity);
  await refileOwnerExercises(owner);
  const splits = await listSplits(owner);
  return json({ splits });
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
  const parsed = parseSplitInput(body);
  if ("error" in parsed) return error(parsed.error, 400);
  const owner = ownerKey(identity);
  const stamped = stampSplitMuscles(parsed);
  const split = await createSplit(owner, stamped, true);
  for (const day of stamped.days) {
    await rememberWorkoutNames(owner, {
      title: day.name,
      workoutDate: "2000-01-01",
      notes: "",
      exercises: day.exercises,
    });
  }
  return json({ split }, 201);
}
