import { json, ownerKey, requireViewer } from "@/lib/http";
import { refileOwnerExercises } from "@/lib/refile";
import { progressSummary } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const today = new URL(request.url).searchParams.get("today") ?? "";
  const owner = ownerKey(identity);
  await refileOwnerExercises(owner);
  const progress = await progressSummary(owner, today);
  return json({ progress });
}
