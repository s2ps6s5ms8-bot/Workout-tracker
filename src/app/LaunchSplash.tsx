"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { APPLE_TOUCH_ICON_DATA_URI } from "./apple-touch-icon-data";

const HOLD_MS = 2300;
const FADE_MS = 400;
const EXIT_FALLBACK_MS = FADE_MS + 220;

type Phase = "ready" | "play" | "exit" | "gone";

export function LaunchSplash() {
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const phaseRef = useRef<Phase>("ready");
  const holdLeftRef = useRef(HOLD_MS);
  const holdStartedAtRef = useRef<number | null>(null);
  const fadeLeftRef = useRef(EXIT_FALLBACK_MS);
  const fadeStartedAtRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const framesRef = useRef<number[]>([]);

  phaseRef.current = phase;

  function clearTimers() {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }

  function clearFrames() {
    for (const id of framesRef.current) window.cancelAnimationFrame(id);
    framesRef.current = [];
  }

  function finish() {
    clearTimers();
    clearFrames();
    phaseRef.current = "gone";
    setPhase("gone");
  }

  function startExit() {
    if (phaseRef.current === "exit" || phaseRef.current === "gone") return;
    clearTimers();
    holdStartedAtRef.current = null;
    holdLeftRef.current = 0;
    fadeLeftRef.current = EXIT_FALLBACK_MS;
    phaseRef.current = "exit";
    setPaused(false);
    setPhase("exit");
  }

  function armHold() {
    if (phaseRef.current !== "play" || holdStartedAtRef.current != null) return;
    if (document.visibilityState !== "visible") return;
    holdStartedAtRef.current = performance.now();
    timersRef.current.push(
      window.setTimeout(() => {
        holdStartedAtRef.current = null;
        holdLeftRef.current = 0;
        startExit();
      }, holdLeftRef.current),
    );
  }

  function pauseHold() {
    if (holdStartedAtRef.current == null) return;
    holdLeftRef.current = Math.max(0, holdLeftRef.current - (performance.now() - holdStartedAtRef.current));
    holdStartedAtRef.current = null;
    clearTimers();
  }

  function armFadeFallback() {
    if (phaseRef.current !== "exit" || fadeStartedAtRef.current != null) return;
    if (document.visibilityState !== "visible") return;
    fadeStartedAtRef.current = performance.now();
    timersRef.current.push(
      window.setTimeout(() => {
        fadeStartedAtRef.current = null;
        finish();
      }, fadeLeftRef.current),
    );
  }

  function pauseFadeFallback() {
    if (fadeStartedAtRef.current == null) return;
    fadeLeftRef.current = Math.max(0, fadeLeftRef.current - (performance.now() - fadeStartedAtRef.current));
    fadeStartedAtRef.current = null;
    clearTimers();
  }

  useLayoutEffect(() => {
    if (phase === "play") armHold();
    if (phase === "exit") armFadeFallback();
    // Hold and fade clocks are armed from the committed phase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }

    let cancelled = false;

    function startWhenVisible() {
      if (cancelled || phaseRef.current !== "ready") return;
      if (document.visibilityState !== "visible") return;
      clearFrames();
      const first = window.requestAnimationFrame(() => {
        const second = window.requestAnimationFrame(() => {
          if (cancelled || phaseRef.current !== "ready") return;
          if (document.visibilityState !== "visible") return;
          phaseRef.current = "play";
          setPhase("play");
        });
        framesRef.current.push(second);
      });
      framesRef.current.push(first);
    }

    function onVisibility() {
      const visible = document.visibilityState === "visible";
      setPaused(!visible);
      if (!visible) {
        clearFrames();
        if (phaseRef.current === "play") pauseHold();
        if (phaseRef.current === "exit") pauseFadeFallback();
        return;
      }
      if (phaseRef.current === "ready") startWhenVisible();
      if (phaseRef.current === "play") armHold();
      if (phaseRef.current === "exit") armFadeFallback();
    }

    document.addEventListener("visibilitychange", onVisibility);
    startWhenVisible();

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimers();
      clearFrames();
    };
    // Splash clock starts once per page mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "gone") return null;

  const className = [
    "launch-splash",
    phase === "play" || phase === "exit" ? "started" : "",
    phase === "exit" ? "exit" : "",
    paused ? "paused" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={className}
      aria-hidden="true"
      onClick={() => {
        if (phase === "ready" || phase === "play") startExit();
      }}
      onAnimationEnd={(event) => {
        if (phaseRef.current === "exit" && event.target === event.currentTarget && event.animationName === "launch-splash-out") {
          finish();
        }
      }}
    >
      <div className="launch-splash-stage">
        <div className="launch-splash-glow" />
        <div className="launch-splash-ring" />
        <div className="launch-splash-mark">
          {/* Inlined so the logo paints on the first splash frame with no network fetch. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={APPLE_TOUCH_ICON_DATA_URI}
            alt=""
            width={88}
            height={88}
            decoding="sync"
            loading="eager"
          />
        </div>
      </div>
      <div className="launch-splash-word">
        <strong>Trainz</strong>
        <span className="launch-splash-bar" />
        <span className="launch-splash-tag">Track your gainz</span>
      </div>
    </div>
  );
}
