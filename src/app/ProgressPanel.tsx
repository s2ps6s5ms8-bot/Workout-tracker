"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ExerciseProgress,
  ProgressStatus,
  ProgressSummary,
  WeeklyRecap,
  WeeklyRecapLift,
  Workout,
} from "@/lib/types";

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

function lineColor(status: ProgressStatus): string {
  if (status === "progressing") return "#22C55E";
  if (status === "declining") return "#EF4444";
  return "#94A0B8";
}

function formatPointDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function TrendLine({
  history,
  status,
  bestLabel,
  inspectKey,
}: {
  history: { date: string; value: number; label: string }[];
  status: ProgressStatus;
  bestLabel: string;
  inspectKey: string;
}) {
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    setActive(null);
  }, [inspectKey]);

  useEffect(() => {
    if (active === null) return;
    function clear(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest(`[data-trend="${inspectKey}"]`)) return;
      setActive(null);
    }
    document.addEventListener("pointerdown", clear);
    return () => document.removeEventListener("pointerdown", clear);
  }, [active, inspectKey]);

  if (history.length === 0) return null;
  const width = 280;
  const height = 56;
  const pad = 10;
  const values = history.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1);
  const coords = history.map((point, index) => {
    const x = history.length === 1 ? width / 2 : pad + (index / (history.length - 1)) * (width - pad * 2);
    const y = height - pad - ((point.value - min) / span) * (height - pad * 2);
    return { x, y };
  });
  const selected = active === null ? null : history[active];
  return (
    <div className="trend-block" data-trend={inspectKey}>
      <p className="meta">
        {selected ? `${formatPointDate(selected.date)} · ${selected.label}` : bestLabel}
      </p>
      <svg className="trend-line" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Session trend">
        <polyline
          fill="none"
          stroke={lineColor(status)}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ")}
        />
        {coords.map((point, index) => (
          <g key={`${history[index].date}-${index}`}>
            <circle
              className="trend-hit"
              cx={point.x}
              cy={point.y}
              r="16"
              onPointerDown={(event) => {
                event.stopPropagation();
                setActive(index);
              }}
            />
            <circle
              className={`trend-dot${active === index ? " on" : ""}`}
              cx={point.x}
              cy={point.y}
              r={active === index ? 4.5 : 3}
              fill={active === index ? "#f5f7fa" : lineColor(status)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

function recapTeaser(recap: WeeklyRecap): string {
  if (!recap.ready) return recap.overall;
  const progressing = recap.lifts.filter((lift) => lift.status === "progressing").length;
  const declining = recap.lifts.filter((lift) => lift.status === "declining").length;
  const held = recap.lifts.filter((lift) => lift.status === "plateaued").length;
  const parts = [
    progressing ? `${progressing} progressing` : "",
    declining ? `${declining} declining` : "",
    held ? `${held} held` : "",
  ].filter(Boolean);
  return parts.join(" · ") || recap.overall;
}

function muscleStatus(lifts: WeeklyRecapLift[]): ProgressStatus {
  if (lifts.some((lift) => lift.status === "declining")) return "declining";
  if (lifts.some((lift) => lift.status === "plateaued") && !lifts.some((lift) => lift.status === "progressing")) {
    return "plateaued";
  }
  if (lifts.some((lift) => lift.status === "progressing")) return "progressing";
  return "baseline";
}

function RecapPage({ recap, onClose }: { recap: WeeklyRecap; onClose: () => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [moreTips, setMoreTips] = useState(false);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 799px)");
    const sync = () => {
      const app = document.querySelector(".app");
      setHost(phone.matches && app instanceof HTMLElement ? app : null);
    };
    sync();
    phone.addEventListener("change", sync);
    return () => phone.removeEventListener("change", sync);
  }, []);

  const groups = recap.muscles.map((muscle) => ({
    name: muscle.name,
    status: muscle.status,
    lifts: recap.lifts.filter((lift) => lift.muscle === muscle.name),
  }));
  const visibleTips = recap.tips.slice(0, 4);
  const extraTips = recap.tips.slice(4);
  const page = (
    <div className="recap-page" role="dialog" aria-label="Weekly recap">
      <div className="recap-page-bar">
        <button type="button" className="recap-back" onClick={onClose}>
          ‹ Progress
        </button>
      </div>
      <div className="recap-page-scroll">
      <div className="recap-page-head">
        <strong>Weekly recap</strong>
        <span>{recap.windowNote}</span>
      </div>
      <p className="week-recap-overall">{recap.overall}</p>

      {groups.map((group) => {
        const status = group.lifts.length === 0 ? group.status : muscleStatus(group.lifts);
        const label = group.lifts.length === 0 && status === "none" ? "Not trained" : statusLabel(status);
        return (
          <section className="recap-muscle" key={group.name}>
            <div className="recap-muscle-head">
              <strong>{group.name}</strong>
              <span className={`status-pill ${status}`}>{label}</span>
            </div>
            {group.lifts.length > 0 ? (
              <ul>
                {group.lifts.map((lift) => (
                  <li key={lift.name}>
                    <span className="recap-lift-name">{lift.name}</span>
                    <span className="recap-lift-change">
                      {lift.change}
                      {lift.badge ? <span className="pr-badge">{lift.badge}</span> : null}
                    </span>
                    <span className={`recap-flag${lift.working ? " on" : ""}`}>
                      {lift.working ? "Working" : "Not working"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}

      {recap.tips.length > 0 ? (
        <div className="week-recap-block recap-tips">
          <span>Tips</span>
          <ul>
            {(moreTips ? recap.tips : visibleTips).map((tip) => (
              <li key={`${tip.muscle}-${tip.lift}-${tip.text}`}>
                <strong>
                  {tip.lift} · {tip.muscle}
                </strong>
                <span>{tip.text}</span>
              </li>
            ))}
          </ul>
          {extraTips.length > 0 ? (
            <button type="button" className="recap-more-tips" onClick={() => setMoreTips((open) => !open)}>
              {moreTips ? "Fewer tips" : `More tips (${extraTips.length})`}
            </button>
          ) : null}
        </div>
      ) : null}
      </div>
    </div>
  );
  return host ? createPortal(page, host) : page;
}

export function ProgressPanel({
  progress,
  workouts,
  recapNew = false,
  active = true,
  onRecapViewed,
  formatDate,
  formatSet,
  onEdit,
  onLogAgain,
  onDelete,
}: {
  progress: ProgressSummary | null;
  workouts: Workout[];
  recapNew?: boolean;
  active?: boolean;
  onRecapViewed?: () => void;
  formatDate: (iso: string) => string;
  formatSet: (
    kind: Workout["exercises"][number]["kind"],
    set: Workout["exercises"][number]["sets"][number],
  ) => string;
  onEdit: (workout: Workout) => void;
  onLogAgain: (workout: Workout) => void;
  onDelete: (workout: Workout) => void;
}) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const groups = progress?.muscleGroups ?? [];
  const recap = progress?.weeklyRecap ?? null;

  useEffect(() => {
    if (!active) setRecapOpen(false);
  }, [active]);

  useEffect(() => {
    function closeRecap() {
      setRecapOpen(false);
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") closeRecap();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", closeRecap);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", closeRecap);
      closeRecap();
    };
  }, []);

  if (recapOpen && recap?.ready) {
    return <RecapPage recap={recap} onClose={() => setRecapOpen(false)} />;
  }

  return (
    <section className="stack">
      {recap ? (
        <button
          type="button"
          className="week-recap week-recap-entry"
          onClick={() => {
            if (!recap.ready) return;
            setRecapOpen(true);
            onRecapViewed?.();
          }}
        >
          <div className="week-recap-head">
            <strong>
              {recap.headline}
              {recapNew ? <span className="recap-new">New</span> : null}
            </strong>
            {recap.windowNote ? <span>{recap.windowNote}</span> : recap.weekLabel ? <span>{recap.weekLabel}</span> : null}
          </div>
          <p className="week-recap-overall">{recapTeaser(recap)}</p>
          {recap.ready ? (
            <span className="recap-see">
              See full recap
              <span aria-hidden="true">›</span>
            </span>
          ) : null}
        </button>
      ) : null}

      <div className="progress-section-head">
        <h2>Latest session vs previous</h2>
        <p className="streak-chip">
          <strong>{progress?.currentStreak ?? 0}</strong>
          <span>day streak</span>
        </p>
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
                <strong>{group.name === "Other / Cardio" ? "Cardio" : group.name}</strong>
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
                        <TrendLine
                          history={exercise.history}
                          status={exercise.status}
                          bestLabel={formatBest(exercise)}
                          inspectKey={`${group.name}:${exercise.name}`}
                        />
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <div className={`past-workouts${pastOpen ? " open" : ""}`}>
        <button
          type="button"
          className="past-workouts-toggle"
          aria-expanded={pastOpen}
          onClick={() => setPastOpen((open) => !open)}
        >
          <span>Past workouts</span>
          <span className="past-workouts-meta">
            <span>{workouts.length}</span>
            <span aria-hidden="true">{pastOpen ? "▴" : "▾"}</span>
          </span>
        </button>
        {pastOpen ? (
          <div className="past-workouts-list">
            {workouts.length === 0 ? (
              <p className="meta">No workouts yet.</p>
            ) : (
              workouts.map((workout) => (
                <article className="history-card past-workout" key={workout.id}>
                  <div>
                    <h2>{workout.title}</h2>
                    <div className="meta">
                      {formatDate(workout.workoutDate)} · {workout.exercises.length} exercise
                      {workout.exercises.length === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="detail">
                    {workout.exercises.map((exercise) => (
                      <div className="history-exercise" key={exercise.id}>
                        <strong>{exercise.name}</strong>
                        <ol className="set-list">
                          {exercise.sets.map((set, setIndex) => (
                            <li key={set.id}>
                              Set {setIndex + 1}. {formatSet(exercise.kind, set)}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                    {workout.notes ? <p>{workout.notes}</p> : null}
                    <div className="actions">
                      <button type="button" className="ghost" onClick={() => onEdit(workout)}>
                        Edit
                      </button>
                      <button type="button" className="chip" onClick={() => onLogAgain(workout)}>
                        Log again
                      </button>
                      <button type="button" className="danger" onClick={() => onDelete(workout)}>
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
