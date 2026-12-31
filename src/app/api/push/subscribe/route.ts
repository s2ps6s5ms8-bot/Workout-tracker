import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { savePushSubscription } from "@/lib/rest-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  const subscription = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (
    typeof subscription?.endpoint !== "string" ||
    typeof subscription.keys?.p256dh !== "string" ||
    typeof subscription.keys?.auth !== "string"
  ) {
    return error("Send a push subscription.", 400);
  }
  try {
    await savePushSubscription(ownerKey(identity), {
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save subscription.", 400);
  }
  return json({ ok: true });
}
