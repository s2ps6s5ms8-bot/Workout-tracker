import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { rememberWorkoutNames } from "@/lib/saved-names";
import {
  deleteSplit,
  getSplit,
  reorderDayExercises,
  updateSplit,
  updateSplitWeekdays,
} from "@/lib/splits";
import { stampSplitMuscles } from "@/lib/muscles";
import { parseSplitInput } from "@/lib/validate";
import { normalizeWeekdays } from "@/lib/weekdays";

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
  if (!validId(id)) return error("Split not found.", 404);
  const split = await getSplit(ownerKey(identity), id);
  if (!split) return error("Split not found.", 404);
  return json({ split });
}

export async function PUT(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Split not found.", 404);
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
  const split = await updateSplit(owner, id, stamped);
  if (!split) return error("Split not found.", 404);
  for (const day of stamped.days) {
    await rememberWorkoutNames(owner, {
      title: day.name,
      workoutDate: "2000-01-01",
      notes: "",
      exercises: day.exercises,
    });
  }
  return json({ split });
}

export async function PATCH(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Split not found.", 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  if (
    body &&
    typeof body === "object" &&
    typeof (body as { dayId?: unknown }).dayId === "string" &&
    Array.isArray((body as { exerciseNames?: unknown }).exerciseNames)
  ) {
    const dayId = (body as { dayId: string }).dayId;
    const exerciseNames = ((body as { exerciseNames: unknown[] }).exerciseNames).filter(
      (name): name is string => typeof name === "string" && name.trim() !== "",
    );
    if (!validId(dayId) || exerciseNames.length === 0) return error("Send the exercise order.", 400);
    const split = await reorderDayExercises(ownerKey(identity), id, dayId, exerciseNames);
    if (!split) return error("Split not found.", 404);
    return json({ split });
  }
  if (!body || typeof body !== "object" || !Array.isArray((body as { days?: unknown }).days)) {
    return error("Send the weekday assignments.", 400);
  }
  const days = ((body as { days: unknown[] }).days).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { id?: unknown; weekdays?: unknown };
    if (typeof row.id !== "string" || !validId(row.id)) return [];
    return [{ id: row.id, weekdays: normalizeWeekdays(row.weekdays) }];
  });
  const split = await updateSplitWeekdays(ownerKey(identity), id, days);
  if (!split) return error("Split not found.", 404);
  return json({ split });
}

export async function DELETE(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!validId(id)) return error("Split not found.", 404);
  const deleted = await deleteSplit(ownerKey(identity), id);
  if (!deleted) return error("Split not found.", 404);
  return new Response(null, { status: 204, headers: { "cache-control": "private, no-store" } });
}
