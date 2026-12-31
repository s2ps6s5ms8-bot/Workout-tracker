import { after } from "next/server";
import { error, json, ownerKey, requireViewer } from "@/lib/http";
import {
  cancelRestPush,
  flushDueRestPushes,
  scheduleRestPush,
  startRestPushLoop,
  waitAndSendRestPush,
} from "@/lib/rest-push";

export const maxDuration = 300;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  startRestPushLoop();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  const endsAt = typeof (body as { endsAt?: unknown })?.endsAt === "string" ? (body as { endsAt: string }).endsAt : "";
  const fireAt = new Date(endsAt);
  const owner = ownerKey(identity);
  try {
    await scheduleRestPush(owner, fireAt);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not schedule rest.", 400);
  }
  after(() => waitAndSendRestPush(owner, fireAt));
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await cancelRestPush(ownerKey(identity));
  await flushDueRestPushes();
  return json({ ok: true });
}
