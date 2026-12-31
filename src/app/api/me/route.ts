import { json, ownerKey, requireViewer, viewerLabel } from "@/lib/http";
import { refileOwnerExercises } from "@/lib/refile";
import { startRestPushLoop } from "@/lib/rest-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  startRestPushLoop();
  await refileOwnerExercises(ownerKey(identity));
  return json({
    name: viewerLabel(identity),
    kind: identity.kind,
  });
}
