import { json, ownerKey, requireViewer } from "@/lib/http";
import { progressSummary } from "@/lib/workouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const today = new URL(request.url).searchParams.get("today") ?? "";
  const progress = await progressSummary(ownerKey(identity), today);
  return json({ progress });
}
