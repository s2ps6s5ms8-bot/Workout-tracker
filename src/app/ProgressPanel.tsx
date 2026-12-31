"use client";

import { useState } from "react";
import type {
  ExerciseProgress,
  ProgressStatus,
  ProgressSummary,
  WeeklyRecap,
  WeeklyRecapLine,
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

function TrendLine({ history, status }: { history: { date: string; value: number }[]; status: ProgressStatus }) {
  if (history.length === 0) return null;
  const width = 280;
  const height = 44;
  const pad = 4;
  const values = history.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1);
  const points = history.map((point, index) => {
    const x = history.length === 1 ? width / 2 : pad + (index / (history.length - 1)) * (width - pad * 2);
    const y = height - pad - ((point.value - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg className="trend-line" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Session trend">
      <polyline
        fill="none"
        stroke={lineColor(status)}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points.join(" ")}
      />
    </svg>
  );
}

function RecapLines({ items }: { items: WeeklyRecapLine[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.text}>
          <span>{item.text}</span>
          {item.pr ? <span className="pr-badge">PR</span> : null}
        </li>
      ))}
    </ul>
  );
}

function RecapPage({ recap, onClose }: { recap: WeeklyRecap; onClose: () => void }) {
  const progressing = recap.lifts.filter((lift) => lift.status === "progressing");
  const declining = recap.lifts.filter((lift) => lift.status === "declining");
  const held = recap.lifts.filter((lift) => lift.status === "plateaued");
  return (
    <div className="recap-page" role="dialog" aria-label="Weekly recap">
      <div className="recap-page-head">
        <button type="button" className="text-btn" onClick={onClose}>
          Back
        </button>
        <strong>Weekly recap</strong>
        <span>{recap.windowNote}</span>
      </div>
      <p className="week-recap-overall">{recap.overall}</p>
      {recap.comparisonNote ? <p className="week-recap-note">{recap.comparisonNote}</p> : null}

      <div className="week-recap-block">
        <span>Muscles</span>
        <ul>
          {recap.muscles.map((muscle) => (
            <li key={muscle.name}>
              <span>
                {muscle.name} · {muscle.note}
              </span>
              <span className={`status-pill ${muscle.status}`}>{statusLabel(muscle.status)}</span>
            </li>
          ))}
        </ul>
      </div>

      {progressing.length > 0 ? (
        <div className="week-recap-block">
          <span>Progressing</span>
          <RecapLines items={progressing.map((lift) => ({ text: lift.text, pr: lift.pr }))} />
        </div>
      ) : null}
      {declining.length > 0 ? (
        <div className="week-recap-block">
          <span>Declining</span>
          <RecapLines items={declining.map((lift) => ({ text: lift.text, pr: lift.pr }))} />
        </div>
      ) : null}
      {held.length > 0 ? (
        <div className="week-recap-block">
          <span>Same</span>
          <RecapLines items={held.map((lift) => ({ text: lift.text, pr: lift.pr }))} />
        </div>
      ) : null}
      {recap.keepDoing.length > 0 ? (
        <div className="week-recap-block">
          <span>Working</span>
          <RecapLines items={recap.keepDoing} />
        </div>
      ) : null}
      {recap.workOn.length > 0 ? (
        <div className="week-recap-block">
          <span>Not working</span>
          <RecapLines items={recap.workOn} />
        </div>
      ) : null}
      {recap.tips.length > 0 ? (
        <div className="week-recap-block">
          <span>Tips</span>
          <ul>
            {recap.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ProgressPanel({
  progress,
  workouts,
  recapNew = false,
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
          <p className="week-recap-overall">{recap.overall}</p>
          {recap.keepDoing.length > 0 ? (
            <div className="week-recap-block">
              <span>Keep doing</span>
              <RecapLines items={recap.keepDoing} />
            </div>
          ) : null}
          {recap.workOn.length > 0 ? (
            <div className="week-recap-block">
              <span>Work on</span>
              <RecapLines items={recap.workOn} />
            </div>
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
                        <p className="meta">{formatBest(exercise)}</p>
                        <TrendLine history={exercise.history} status={exercise.status} />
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
