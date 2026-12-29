import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { rememberWorkoutNames } from "@/lib/saved-names";
import { applyLoggedProgressToSplits } from "@/lib/splits";
import { parseWorkoutInput } from "@/lib/validate";
import { deleteWorkout, getWorkout, updateWorkout } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function validId(id: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function GET(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Workout not found.", 404);
  const workout = await getWorkout(ownerKey(identity), id);
  if (!workout) return error("Workout not found.", 404);
  return json({ workout });
}

export async function PUT(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Workout not found.", 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  const parsed = parseWorkoutInput(body);
  if ("error" in parsed) return error(parsed.error, 400);
  const owner = ownerKey(identity);
  const workout = await updateWorkout(owner, id, parsed);
  if (!workout) return error("Workout not found.", 404);
  await rememberWorkoutNames(owner, parsed);
  await applyLoggedProgressToSplits(owner, parsed.exercises);
  return json({ workout });
}

export async function DELETE(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Workout not found.", 404);
  const deleted = await deleteWorkout(ownerKey(identity), id);
  if (!deleted) return error("Workout not found.", 404);
  return new Response(null, { status: 204, headers: { "cache-control": "private, no-store" } });
}
