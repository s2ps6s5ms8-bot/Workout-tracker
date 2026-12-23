import { json, ownerKey, requireViewer } from "@/lib/http";
import { recentExercises } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const exercises = await recentExercises(ownerKey(identity));
  return json({ exercises });
}
