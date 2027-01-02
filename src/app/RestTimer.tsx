"use client";

import { useEffect, useRef, useState } from "react";

const REST_KEY = "trainz.restSeconds";
const NOTICE_KEY = "trainz.restNotice";
const DEFAULT_REST = 120;
const PRESETS = [60, 90, 120, 180];

function readRestSeconds(): number {
  if (typeof window === "undefined") return DEFAULT_REST;
  const raw = window.localStorage.getItem(REST_KEY);
  const value = raw === null ? DEFAULT_REST : Number(raw);
  return PRESETS.includes(value) ? value : DEFAULT_REST;
}

function formatRest(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function urlBase64ToUint8Array(base64: string): BufferSource {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
  return output.buffer;
}

async function subscribeForRestPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return false;
  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const vapid = await fetch("/api/push/vapid", { cache: "no-store" });
  if (!vapid.ok) return false;
  const { publicKey } = (await vapid.json()) as { publicKey: string };
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  const saved = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return saved.ok;
}

function shortTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

async function sendTestPush(): Promise<string> {
  const response = await fetch("/api/push/test", { method: "POST" });
  const statusBody = await fetch("/api/push/status", { cache: "no-store" });
  const status = statusBody.ok
    ? ((await statusBody.json()) as {
        scheduledAt?: string | null;
        dueAt?: string | null;
        sentAt?: string | null;
        lastSendStatus?: number | null;
        lastError?: string | null;
      })
    : null;
  const push = response.ok
    ? ((await response.json()) as { results?: { status: number }[] }).results?.[0]?.status
    : null;
  const test = push ? `Push ${push}` : response.ok ? "No subscription" : "Test failed";
  if (!status) return test;
  return `${test} · sched ${shortTime(status.scheduledAt)} · due ${shortTime(status.dueAt)} · sent ${shortTime(status.sentAt)} · ${status.lastSendStatus ?? status.lastError ?? "—"}`;
}

async function scheduleRestPush(endsAt: number): Promise<void> {
  if (typeof window === "undefined" || Notification.permission !== "granted") return;
  await subscribeForRestPush().catch(() => false);
  await fetch("/api/rest-push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endsAt: new Date(endsAt).toISOString() }),
  }).catch(() => undefined);
}

async function cancelRestPush(): Promise<void> {
  if (typeof window === "undefined") return;
  await fetch("/api/rest-push", { method: "DELETE" }).catch(() => undefined);
}

export function RestTimer({ startNonce, resetNonce = 0 }: { startNonce: number; resetNonce?: number }) {
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [testNote, setTestNote] = useState<string | null>(null);
  const pressTimer = useRef<number | null>(null);
  const [restSeconds, setRestSeconds] = useState(DEFAULT_REST);
  const [remainingMs, setRemainingMs] = useState(DEFAULT_REST * 1000);
  const [durationMs, setDurationMs] = useState(DEFAULT_REST * 1000);
  const endTimeRef = useRef(0);
  const durationRef = useRef(DEFAULT_REST * 1000);
  const doneTimer = useRef<number | null>(null);

  function clearDoneTimer() {
    if (doneTimer.current) window.clearTimeout(doneTimer.current);
    doneTimer.current = null;
  }

  function hide(cancelPush = true) {
    clearDoneTimer();
    setVisible(false);
    setDone(false);
    setPresetsOpen(false);
    if (cancelPush) void cancelRestPush();
  }

  function begin(seconds: number) {
    clearDoneTimer();
    const nextDuration = seconds * 1000;
    durationRef.current = nextDuration;
    endTimeRef.current = Date.now() + nextDuration;
    setDurationMs(nextDuration);
    setRemainingMs(nextDuration);
    setDone(false);
    setPresetsOpen(false);
    setVisible(true);
    void scheduleRestPush(endTimeRef.current);
    try {
      const decided = window.localStorage.getItem(NOTICE_KEY);
      if (!decided && "Notification" in window && Notification.permission === "default") {
        setNoticeOpen(true);
      }
    } catch {
      // The prompt can stay closed if storage is unavailable.
    }
  }

  function markDone() {
    setRemainingMs(0);
    setDone(true);
    setPresetsOpen(false);
    try {
      navigator.vibrate?.(120);
    } catch {
      // Vibration is optional and may be blocked.
    }
    clearDoneTimer();
    doneTimer.current = window.setTimeout(() => hide(false), 1500);
  }

  useEffect(() => {
    setRestSeconds(readRestSeconds());
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    if ("Notification" in window && Notification.permission === "granted") {
      void subscribeForRestPush().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (resetNonce <= 0) return;
    hide(true);
    // Day change clears an unfinished rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  useEffect(() => {
    if (startNonce <= 0) return;
    begin(readRestSeconds());
    // Restart from the saved default whenever a set is checked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startNonce]);

  useEffect(() => {
    if (!visible || done) return;
    function tick() {
      const left = endTimeRef.current - Date.now();
      if (left <= 0) {
        markDone();
        return;
      }
      setRemainingMs(left);
    }
    tick();
    const id = window.setInterval(tick, 250);
    function onVisible() {
      if (document.visibilityState === "visible") tick();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // markDone closes over the latest dismiss timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, done, startNonce]);

  useEffect(() => () => clearDoneTimer(), []);

  const progress = durationMs <= 0 ? 0 : Math.max(0, Math.min(1, remainingMs / durationMs));

  function nudge(deltaSeconds: number) {
    if (done) return;
    const nextEnd = Math.max(Date.now(), endTimeRef.current + deltaSeconds * 1000);
    endTimeRef.current = nextEnd;
    const left = nextEnd - Date.now();
    if (left <= 0) {
      markDone();
      return;
    }
    setRemainingMs(left);
    void scheduleRestPush(nextEnd);
  }

  function choosePreset(seconds: number) {
    window.localStorage.setItem(REST_KEY, String(seconds));
    setRestSeconds(seconds);
    begin(seconds);
  }

  async function allowNotices() {
    try {
      window.localStorage.setItem(NOTICE_KEY, "asked");
    } catch {
      // Permission can still be requested if storage fails.
    }
    setNoticeOpen(false);
    const ok = await subscribeForRestPush().catch(() => false);
    if (ok) void scheduleRestPush(endTimeRef.current);
  }

  function declineNotices() {
    try {
      window.localStorage.setItem(NOTICE_KEY, "declined");
    } catch {
      // Declining still closes the prompt.
    }
    setNoticeOpen(false);
  }

  if (!visible && !noticeOpen) return null;

  return (
    <div className="rest-timer-layer">
      {noticeOpen ? (
        <div className="rest-notice" role="dialog" aria-label="Rest notifications">
          <span>Notify when rest ends?</span>
          <button type="button" className="chip" onClick={() => void allowNotices()}>
            Allow
          </button>
          <button type="button" className="text-btn" onClick={declineNotices}>
            No
          </button>
        </div>
      ) : null}
      {visible ? (
        <div
          className={`rest-pill${done ? " done" : ""}`}
          role="status"
          aria-live="polite"
          onClick={() => {
            if (done) hide(false);
          }}
          onPointerDown={() => {
            if (pressTimer.current) window.clearTimeout(pressTimer.current);
            pressTimer.current = window.setTimeout(() => {
              void sendTestPush().then((note) => setTestNote(note));
            }, 650);
          }}
          onPointerUp={() => {
            if (pressTimer.current) window.clearTimeout(pressTimer.current);
            pressTimer.current = null;
          }}
          onPointerCancel={() => {
            if (pressTimer.current) window.clearTimeout(pressTimer.current);
            pressTimer.current = null;
          }}
        >
          {done ? (
            <strong className="rest-done">Rest done</strong>
          ) : (
            <>
              <span className="rest-label">Rest</span>
              <button
                type="button"
                className="rest-nudge"
                aria-label="Subtract 15 seconds"
                onClick={() => nudge(-15)}
              >
                -15s
              </button>
              <button
                type="button"
                className="rest-time"
                aria-label="Choose rest duration"
                onClick={() => setPresetsOpen((open) => !open)}
              >
                {formatRest(remainingMs / 1000)}
              </button>
              <button
                type="button"
                className="rest-nudge"
                aria-label="Add 15 seconds"
                onClick={() => nudge(15)}
              >
                +15s
              </button>
            </>
          )}
          <button type="button" className="rest-dismiss" aria-label="Dismiss rest timer" onClick={() => hide(true)}>
            ✕
          </button>
          {presetsOpen && !done ? (
            <div className="rest-presets" role="listbox" aria-label="Rest duration">
              {PRESETS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className={`rest-preset${seconds === restSeconds ? " on" : ""}`}
                  onClick={() => choosePreset(seconds)}
                >
                  {formatRest(seconds)}
                </button>
              ))}
            </div>
          ) : null}
          <span className="rest-progress" style={{ width: `${done ? 100 : progress * 100}%` }} />
        </div>
      ) : null}
      {testNote ? <span className="rest-test-note">{testNote}</span> : null}
    </div>
  );
}
