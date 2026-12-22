"use client";

import { useEffect, useRef, useState } from "react";

const REST_KEY = "trainz.restSeconds";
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

export function RestTimer({ startNonce }: { startNonce: number }) {
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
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

  function hide() {
    clearDoneTimer();
    setVisible(false);
    setDone(false);
    setPresetsOpen(false);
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
    doneTimer.current = window.setTimeout(() => hide(), 3000);
  }

  useEffect(() => {
    setRestSeconds(readRestSeconds());
  }, []);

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

  if (!visible) return null;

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
  }

  function choosePreset(seconds: number) {
    window.localStorage.setItem(REST_KEY, String(seconds));
    setRestSeconds(seconds);
    begin(seconds);
  }

  return (
    <div className="rest-timer-layer">
      <div
        className={`rest-pill${done ? " done" : ""}`}
        role="status"
        aria-live="polite"
        onClick={() => {
          if (done) hide();
        }}
      >
        {done ? (
          <strong className="rest-done">Rest done ✓</strong>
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
        <button type="button" className="rest-dismiss" aria-label="Dismiss rest timer" onClick={hide}>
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
    </div>
  );
}
