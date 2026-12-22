"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function LaunchSplash() {
  const [phase, setPhase] = useState<"play" | "exit" | "gone">("play");

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setPhase("gone");
      return;
    }
    const exitTimer = window.setTimeout(() => setPhase("exit"), 750);
    const goneTimer = window.setTimeout(() => setPhase("gone"), 1000);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(goneTimer);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div className={`launch-splash${phase === "exit" ? " exit" : ""}`} aria-hidden="true">
      <div className="launch-splash-glow" />
      <div className="launch-splash-mark">
        <Image src="/icon-192.png" alt="" width={88} height={88} priority />
      </div>
      <div className="launch-splash-word">
        <strong>Trainz</strong>
        <span className="launch-splash-bar" />
      </div>
    </div>
  );
}
