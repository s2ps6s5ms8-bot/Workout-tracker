"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export function LaunchSplash() {
  const [phase, setPhase] = useState<"play" | "exit" | "gone">("play");
  const timers = useRef<number[]>([]);

  function clearTimers() {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }

  function startExit() {
    clearTimers();
    setPhase("exit");
    timers.current.push(window.setTimeout(() => setPhase("gone"), 450));
  }

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setPhase("gone");
      return;
    }
    timers.current.push(window.setTimeout(() => startExit(), 2300));
    return () => clearTimers();
    // startExit only schedules the fade; mount once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      className={`launch-splash${phase === "exit" ? " exit" : ""}`}
      aria-hidden="true"
      onClick={() => {
        if (phase === "play") startExit();
      }}
    >
      <div className="launch-splash-stage">
        <div className="launch-splash-glow" />
        <div className="launch-splash-ring" />
        <div className="launch-splash-mark">
          <Image src="/icon-192.png" alt="" width={88} height={88} priority />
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
