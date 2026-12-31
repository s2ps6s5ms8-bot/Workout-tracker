import { sql } from "./db";

async function pushLib() {
  const loaded = await import("web-push");
  return loaded.default ?? loaded;
}

const VAPID_PUBLIC = "vapid_public";
const VAPID_PRIVATE = "vapid_private";

type PushRow = {
  owner: string;
  fire_at: string | Date;
  title: string;
  body: string;
};

type SubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

const globalPush = globalThis as unknown as {
  restPushTimer?: ReturnType<typeof setInterval>;
  restPushReady?: Promise<void>;
  restPushTickAt?: number;
};

function allowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return (
      host === "fcm.googleapis.com" ||
      host === "android.googleapis.com" ||
      host.endsWith(".push.apple.com") ||
      host === "updates.push.services.mozilla.com" ||
      host.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}

async function readSecret(name: string): Promise<string | null> {
  const rows = await sql<{ value: string }>(`select value from app_secrets where name = $1`, [name]);
  return rows[0]?.value ?? null;
}

async function writeSecret(name: string, value: string): Promise<void> {
  await sql(
    `insert into app_secrets (name, value) values ($1, $2)
     on conflict (name) do update set value = excluded.value`,
    [name, value],
  );
}

export async function vapidPublicKey(): Promise<string> {
  await ensureVapid();
  const key = await readSecret(VAPID_PUBLIC);
  if (!key) throw new Error("Push keys are not ready.");
  return key;
}

async function ensureVapid(): Promise<void> {
  const existingPublic = await readSecret(VAPID_PUBLIC);
  const existingPrivate = await readSecret(VAPID_PRIVATE);
  if (existingPublic && existingPrivate) {
    (await pushLib()).setVapidDetails("mailto:trainz@apps.grok.bot", existingPublic, existingPrivate);
    return;
  }
  const lib = await pushLib();
  const keys = lib.generateVAPIDKeys();
  await writeSecret(VAPID_PUBLIC, keys.publicKey);
  await writeSecret(VAPID_PRIVATE, keys.privateKey);
  lib.setVapidDetails("mailto:trainz@apps.grok.bot", keys.publicKey, keys.privateKey);
}

export async function savePushSubscription(
  owner: string,
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
): Promise<void> {
  if (!allowedPushEndpoint(subscription.endpoint)) {
    throw new Error("Unsupported push endpoint.");
  }
  await sql(
    `insert into push_subscriptions (owner, endpoint, p256dh, auth, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (owner, endpoint) do update
       set p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now()`,
    [owner, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth],
  );
}

export async function scheduleRestPush(owner: string, fireAt: Date): Promise<void> {
  const when = fireAt.getTime();
  if (!Number.isFinite(when)) throw new Error("Rest end time is invalid.");
  const delay = when - Date.now();
  if (delay < 1_000 || delay > 15 * 60_000) throw new Error("Rest end time is out of range.");
  await sql(
    `insert into rest_pushes (owner, fire_at, title, body, sent_at)
     values ($1, $2, $3, $4, null)
     on conflict (owner) do update
       set fire_at = excluded.fire_at, title = excluded.title, body = excluded.body, sent_at = null`,
    [owner, new Date(when).toISOString(), "Trainz", "Rest done"],
  );
  startRestPushLoop();
  await recordPushEvent(owner, "schedule", null, new Date(when).toISOString());
}

export async function cancelRestPush(owner: string): Promise<void> {
  await sql(`delete from rest_pushes where owner = $1`, [owner]);
  await recordPushEvent(owner, "cancel", null, "canceled");
}

export async function waitAndSendRestPush(owner: string, fireAt: Date): Promise<void> {
  const delay = Math.max(0, fireAt.getTime() - Date.now());
  await recordPushEvent(owner, "wait", null, `due ${fireAt.toISOString()}`);
  if (delay > 0) {
    await new Promise((resolve) => setTimeout(resolve, delay + 250));
  }
  const current = await sql<{ fire_at: string | Date; sent_at: string | Date | null }>(
    `select fire_at, sent_at from rest_pushes where owner = $1`,
    [owner],
  );
  const row = current[0];
  if (!row || row.sent_at) return;
  if (Math.abs(new Date(row.fire_at).getTime() - fireAt.getTime()) > 1500) return;
  await sendDueRestPushes();
}

async function recordPushEvent(
  owner: string | null,
  kind: string,
  status: number | null,
  detail: string,
): Promise<void> {
  await sql(
    `insert into push_events (id, owner, kind, status, detail) values ($1, $2, $3, $4, $5)`,
    [crypto.randomUUID(), owner, kind, status, detail.slice(0, 300)],
  );
}

function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "invalid";
  }
}

export async function sendPushToOwner(
  owner: string,
  title: string,
  body: string,
): Promise<{ host: string; status: number }[]> {
  await ensureVapid();
  const subscriptions = await sql<SubscriptionRow>(
    `select endpoint, p256dh, auth from push_subscriptions where owner = $1`,
    [owner],
  );
  const payload = JSON.stringify({ title, body });
  const results: { host: string; status: number }[] = [];
  if (subscriptions.length === 0) {
    await recordPushEvent(owner, "send", 0, "no subscription");
    return results;
  }
  for (const subscription of subscriptions) {
    const host = endpointHost(subscription.endpoint);
    try {
      const response = await (await pushLib()).sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: 120, urgency: "high" },
      );
      const status = Number(response.statusCode ?? 0);
      results.push({ host, status });
      await recordPushEvent(owner, "send", status, host);
      console.log("rest-push", host, status);
    } catch (error) {
      const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
      results.push({ host, status });
      await recordPushEvent(owner, "send", status, host);
      console.log("rest-push", host, status);
      if (status === 404 || status === 410) {
        await sql(`delete from push_subscriptions where owner = $1 and endpoint = $2`, [owner, subscription.endpoint]);
      }
    }
  }
  return results;
}

async function sendDueRestPushes(): Promise<void> {
  await ensureVapid();
  const now = Date.now();
  if (!globalPush.restPushTickAt || now - globalPush.restPushTickAt > 30_000) {
    globalPush.restPushTickAt = now;
    await recordPushEvent(null, "tick", null, "loop");
  }
  const due = await sql<PushRow>(
    `select owner, fire_at, title, body
     from rest_pushes
     where sent_at is null and fire_at <= now()
     order by fire_at asc
     limit 20`,
  );
  for (const row of due) {
    const claimed = await sql<{ owner: string }>(
      `update rest_pushes set sent_at = now()
       where owner = $1 and sent_at is null and fire_at <= now()
       returning owner`,
      [row.owner],
    );
    if (claimed.length === 0) continue;
    await sendPushToOwner(row.owner, row.title, row.body);
  }
}

export async function pushStatus(owner: string): Promise<{
  vapidPublicKey: string;
  subscriptions: number;
  pendingFireAt: string | null;
  lastSendStatus: number | null;
  lastTickAt: string | null;
  scheduledAt: string | null;
  dueAt: string | null;
  sentAt: string | null;
  lastError: string | null;
}> {
  const vapidPublicKey = await vapidPublicKeyValue();
  const subscriptions = await sql<{ count: string }>(
    `select count(*)::text as count from push_subscriptions where owner = $1`,
    [owner],
  );
  const pending = await sql<{ fire_at: string | Date; sent_at: string | Date | null }>(
    `select fire_at, sent_at from rest_pushes where owner = $1`,
    [owner],
  );
  const lastSchedule = await sql<{ created_at: string | Date; detail: string | null }>(
    `select created_at, detail from push_events where owner = $1 and kind = 'schedule' order by created_at desc limit 1`,
    [owner],
  );
  const lastSend = await sql<{ status: number | null; detail: string | null; created_at: string | Date }>(
    `select status, detail, created_at from push_events where owner = $1 and kind = 'send' order by created_at desc limit 1`,
    [owner],
  );
  const lastCancel = await sql<{ created_at: string | Date }>(
    `select created_at from push_events where owner = $1 and kind = 'cancel' order by created_at desc limit 1`,
    [owner],
  );
  const lastTick = await sql<{ created_at: string | Date }>(
    `select created_at from push_events where kind = 'tick' order by created_at desc limit 1`,
  );
  const scheduledAt = lastSchedule[0] ? new Date(lastSchedule[0].created_at).toISOString() : null;
  const dueAt = pending[0]
    ? new Date(pending[0].fire_at).toISOString()
    : lastSchedule[0]?.detail ?? null;
  const sentAt = pending[0]?.sent_at
    ? new Date(pending[0].sent_at).toISOString()
    : lastSend[0]
      ? new Date(lastSend[0].created_at).toISOString()
      : null;
  const canceledAfterSchedule =
    lastCancel[0] && lastSchedule[0] && new Date(lastCancel[0].created_at) > new Date(lastSchedule[0].created_at);
  return {
    vapidPublicKey,
    subscriptions: Number(subscriptions[0]?.count ?? 0),
    pendingFireAt: pending[0] && !pending[0].sent_at ? new Date(pending[0].fire_at).toISOString() : null,
    lastSendStatus: lastSend[0]?.status ?? null,
    lastTickAt: lastTick[0] ? new Date(lastTick[0].created_at).toISOString() : null,
    scheduledAt,
    dueAt,
    sentAt: canceledAfterSchedule ? null : sentAt,
    lastError: canceledAfterSchedule
      ? "canceled"
      : lastSend[0] && lastSend[0].status !== 201
        ? lastSend[0].detail || `status ${lastSend[0].status ?? "none"}`
        : null,
  };
}

async function vapidPublicKeyValue(): Promise<string> {
  return vapidPublicKey();
}

export function startRestPushLoop(): void {
  if (globalPush.restPushTimer) return;
  globalPush.restPushReady ??= ensureVapid().catch(() => undefined);
  globalPush.restPushTimer = setInterval(() => {
    void sendDueRestPushes().catch(() => undefined);
  }, 1000);
  void sendDueRestPushes().catch(() => undefined);
}

export async function flushDueRestPushes(): Promise<void> {
  startRestPushLoop();
  await sendDueRestPushes();
}
