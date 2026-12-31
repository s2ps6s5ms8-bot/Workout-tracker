import { json, ownerKey, requireViewer } from "@/lib/http";
import { pushStatus, startRestPushLoop } from "@/lib/rest-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  startRestPushLoop();
  return json(await pushStatus(ownerKey(identity)));
}
