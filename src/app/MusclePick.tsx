"use client";

import { muscleChoicesForDay } from "@/lib/muscles";

export function MusclePick({
  value,
  dayName,
  onPick,
}: {
  value?: string | null;
  dayName?: string | null;
  onPick: (group: string) => void;
}) {
  return (
    <div className="muscle-pick" role="group" aria-label="Muscle group">
      {muscleChoicesForDay(dayName).map((group) => (
        <button
          key={group}
          type="button"
          className={`muscle-pick-btn${value === group ? " on" : ""}`}
          aria-pressed={value === group}
          onClick={() => onPick(group)}
        >
          {group === "Other / Cardio" ? "Cardio" : group}
        </button>
      ))}
    </div>
  );
}
