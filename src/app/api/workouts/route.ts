import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { rememberWorkoutNames } from "@/lib/saved-names";
import { parseWorkoutInput } from "@/lib/validate";
import { createWorkout, listWorkouts } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const workouts = await listWorkouts(ownerKey(identity));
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
  const owner = ownerKey(identity);
  const workout = await createWorkout(owner, parsed);
  await rememberWorkoutNames(owner, parsed);
  return json({ workout }, 201);
}
