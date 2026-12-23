"use client";

import { useState } from "react";
import type { ExerciseProgress, ProgressStatus, ProgressSummary, Workout } from "@/lib/types";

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

export function ProgressPanel({
  progress,
  workouts,
  formatDate,
  formatSet,
  onEdit,
  onLogAgain,
  onDelete,
}: {
  progress: ProgressSummary | null;
  workouts: Workout[];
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
  const [musclesOpen, setMusclesOpen] = useState(false);
  const groups = progress?.muscleGroups ?? [];
  const recap = progress?.weeklyRecap ?? null;

  return (
    <section className="stack">
      {recap ? (
        <article className="week-recap">
          <div className="week-recap-head">
            <strong>{recap.headline}</strong>
            {recap.weekLabel ? <span>{recap.weekLabel}</span> : null}
          </div>
          <p className="week-recap-overall">{recap.overall}</p>
          {recap.comparisonNote ? <p className="week-recap-note">{recap.comparisonNote}</p> : null}
          {recap.keepDoing.length > 0 ? (
            <div className="week-recap-block">
              <span>Keep doing</span>
              <ul>
                {recap.keepDoing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {recap.workOn.length > 0 ? (
            <div className="week-recap-block">
              <span>Work on</span>
              <ul>
                {recap.workOn.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {recap.records.length > 0 ? (
            <div className="week-recap-block">
              <span>New PRs</span>
              <ul>
                {recap.records.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {recap.muscles.length > 0 ? (
            <>
              <button
                type="button"
                className="week-recap-muscles-toggle"
                aria-expanded={musclesOpen}
                onClick={() => setMusclesOpen((open) => !open)}
              >
                <span>By muscle</span>
                <span aria-hidden="true">{musclesOpen ? "▴" : "▾"}</span>
              </button>
              {musclesOpen ? (
                <ul className="week-recap-muscles">
                  {recap.muscles.map((muscle) => (
                    <li key={muscle.name}>
                      <strong>{muscle.name}</strong>
                      <span>{muscle.note}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </article>
      ) : null}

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
