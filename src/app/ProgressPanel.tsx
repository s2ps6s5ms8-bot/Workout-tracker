"use client";

import { useState } from "react";
import type { ExerciseProgress, ProgressStatus, ProgressSummary } from "@/lib/types";

function formatChange(changePct: number | null, status: ProgressStatus): string {
  if (status === "none" || changePct === null) return "—";
  const sign = changePct > 0 ? "+" : "";
  return `${sign}${changePct.toFixed(1)}%`;
}

function statusLabel(status: ProgressStatus): string {
  if (status === "progressing") return "Progressing";
  if (status === "plateaued") return "Plateaued";
  if (status === "declining") return "Declining";
  if (status === "baseline") return "Baseline";
  return "No data";
}

function formatBest(exercise: ExerciseProgress): string {
  if (exercise.kind === "cardio") {
    if (exercise.bestDistanceMiles !== null) return `Best: ${exercise.bestDistanceMiles} mi`;
    if (exercise.bestDurationSeconds !== null) {
      return `Best: ${Math.round(exercise.bestDurationSeconds / 60)} min`;
    }
    return "Best: —";
  }
  if (exercise.bestWeightLbs && exercise.bestWeightLbs > 0) {
    return exercise.bestReps !== null
      ? `Best: ${exercise.bestWeightLbs} lb × ${exercise.bestReps}`
      : `Best: ${exercise.bestWeightLbs} lb`;
  }
  if (exercise.bestReps !== null) return `Best: ${exercise.bestReps} reps`;
  return "Best: —";
}

function MiniBars({ history }: { history: { date: string; value: number }[] }) {
  if (history.length === 0) return null;
  const values = history.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, max * 0.04, 0.01);
  return (
    <div className="bars" aria-hidden="true">
      {history.map((point) => {
        const height = min === max ? 68 : 28 + ((point.value - min) / span) * 72;
        return (
          <div
            key={`${point.date}-${point.value}`}
            className="bar"
            style={{ height: `${height}%` }}
          />
        );
      })}
    </div>
  );
}

export function ProgressPanel({ progress }: { progress: ProgressSummary | null }) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const groups = progress?.muscleGroups ?? [];

  return (
    <section className="stack">
      <div className="stats">
        <div className="stat">
          <strong>{progress?.workoutsThisWeek ?? 0}</strong>
          <span className="muted">This week</span>
        </div>
        <div className="stat">
          <strong>{progress?.totalWorkouts ?? 0}</strong>
          <span className="muted">Total</span>
        </div>
        <div className="stat">
          <strong>{progress?.currentStreak ?? 0}</strong>
          <span className="muted">Day streak</span>
        </div>
      </div>

      <div className="muscle-list">
        {groups.map((group) => {
          const open = openGroup === group.name;
          return (
            <article className={`muscle-card${open ? " open" : ""}`} key={group.name}>
              <button
                type="button"
                className="muscle-row"
                aria-expanded={open}
                onClick={() => setOpenGroup(open ? null : group.name)}
              >
                <strong>{group.name}</strong>
                <span className="muscle-meta">
                  <span className="muscle-change">{formatChange(group.changePct, group.status)}</span>
                  <span className={`status-pill ${group.status}`}>{statusLabel(group.status)}</span>
                </span>
              </button>
              {open ? (
                <div className="muscle-detail">
                  {group.exercises.length === 0 ? (
                    <p className="meta">No logged exercises yet.</p>
                  ) : (
                    group.exercises.map((exercise) => (
                      <div className="muscle-exercise" key={exercise.name}>
                        <div className="spread">
                          <strong>{exercise.name}</strong>
                          <span className="muscle-meta">
                            <span className="muscle-change">
                              {formatChange(exercise.changePct, exercise.status)}
                            </span>
                            <span className={`status-pill ${exercise.status}`}>
                              {statusLabel(exercise.status)}
                            </span>
                          </span>
                        </div>
                        <p className="meta">{formatBest(exercise)}</p>
                        <MiniBars history={exercise.history} />
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
