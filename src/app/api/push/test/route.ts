import { json, ownerKey, requireViewer } from "@/lib/http";
import { sendPushToOwner, startRestPushLoop } from "@/lib/rest-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  startRestPushLoop();
  const results = await sendPushToOwner(ownerKey(identity), "Trainz", "Rest done");
  return json({ results });
}
