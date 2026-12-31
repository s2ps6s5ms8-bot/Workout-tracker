import { error, json, requireViewer } from "@/lib/http";
import { startRestPushLoop, vapidPublicKey } from "@/lib/rest-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    startRestPushLoop();
    return json({ publicKey: await vapidPublicKey() });
  } catch {
    return error("Push is not ready.", 503);
  }
}
