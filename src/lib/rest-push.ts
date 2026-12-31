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
}

export async function cancelRestPush(owner: string): Promise<void> {
  await sql(`delete from rest_pushes where owner = $1`, [owner]);
}

async function sendDueRestPushes(): Promise<void> {
  await ensureVapid();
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
    const subscriptions = await sql<SubscriptionRow>(
      `select endpoint, p256dh, auth from push_subscriptions where owner = $1`,
      [row.owner],
    );
    const payload = JSON.stringify({ title: row.title, body: row.body });
    for (const subscription of subscriptions) {
      try {
        await (await pushLib()).sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
        );
      } catch (error) {
        const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        if (status === 404 || status === 410) {
          await sql(`delete from push_subscriptions where owner = $1 and endpoint = $2`, [
            row.owner,
            subscription.endpoint,
          ]);
        }
      }
    }
  }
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
