"use client";

import { useState } from "react";
import {
  EXERCISE_GROUPS,
  findLibraryExercise,
  namesMatch,
  normalizeName,
} from "@/lib/library";
import type { ExerciseKind, LibraryPayload, RecentExercise, Workout } from "@/lib/types";
import {
  bump,
  draftFromWorkout,
  emptyExercise,
  emptySet,
  lastSetFromRecent,
  type DraftExercise,
  type DraftSet,
  type DraftWorkout,
} from "./draft";

function displayValue(value: string): string {
  return value.trim() === "" ? "0" : value;
}

function setSummary(kind: DraftExercise["kind"], set: DraftSet, setIndex: number): string {
  if (kind === "cardio") {
    return `Set ${setIndex + 1} · ${displayValue(set.durationMin)} min · ${displayValue(set.distanceMiles)} mi`;
  }
  return `Set ${setIndex + 1} · ${displayValue(set.weightLbs)} lb × ${displayValue(set.reps)}`;
}

function formatSessionDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function WorkoutForm({
  draft,
  setDraft,
  library,
  recent,
  titleChoices,
  lastWorkout,
  saving,
  heading,
  showTitleChoices = true,
  compactSets = false,
  saveStatus = null,
  finishLabel,
  openExerciseKey = null,
  onOpenExercise,
  onSetCompleted,
  onSave,
}: {
  draft: DraftWorkout;
  setDraft: (next: DraftWorkout | ((current: DraftWorkout) => DraftWorkout)) => void;
  library: LibraryPayload | null;
  recent: RecentExercise[];
  titleChoices: string[];
  lastWorkout: Workout | null;
  saving: boolean;
  heading: string;
  showTitleChoices?: boolean;
  compactSets?: boolean;
  saveStatus?: "saving" | "saved" | null;
  finishLabel?: string;
  openExerciseKey?: string | null;
  onOpenExercise?: (key: string | null) => void;
  onSetCompleted?: () => void;
  onSave: () => void;
}) {
  const [openSet, setOpenSet] = useState<{ exerciseKey: string; setKey: string } | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [localExerciseKey, setLocalExerciseKey] = useState<string | null>(openExerciseKey);

  const expandedExerciseKey = onOpenExercise ? openExerciseKey : localExerciseKey;

  function setExpandedExercise(key: string | null) {
    setLocalExerciseKey(key);
    onOpenExercise?.(key);
    setOpenSet(null);
  }

  function finishSet(exercise: DraftExercise, setKey: string) {
    const alreadyDone = Boolean(exercise.sets.find((item) => item.key === setKey)?.completed);
    updateSet(exercise.key, setKey, { completed: true });
    if (!alreadyDone) onSetCompleted?.();
    const next = exercise.sets.find((item) => item.key !== setKey && !item.completed);
    setOpenSet(next ? { exerciseKey: exercise.key, setKey: next.key } : null);
  }

  function updateExercise(key: string, patch: Partial<DraftExercise>) {
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) =>
        exercise.key === key ? { ...exercise, ...patch } : exercise,
      ),
    }));
  }

  function updateSet(exerciseKey: string, setKey: string, patch: Partial<DraftSet>) {
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) =>
        exercise.key === exerciseKey
          ? {
              ...exercise,
              sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, ...patch } : set)),
            }
          : exercise,
      ),
    }));
  }

  function applyExerciseChoice(key: string, name: string, kind: ExerciseKind) {
    const previous = lastSetFromRecent(recent, name);
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => {
        if (exercise.key !== key) return exercise;
        const nextSets =
          previous && exercise.sets.length === 1 && exercise.sets[0].reps === "" && exercise.sets[0].weightLbs === ""
            ? [
                emptySet({
                  reps: previous.lastSet.reps === null ? "" : String(previous.lastSet.reps),
                  weightLbs: previous.lastSet.weightLbs === null ? "" : String(previous.lastSet.weightLbs),
                  durationMin:
                    previous.lastSet.durationSeconds === null
                      ? ""
                      : String(Math.round((previous.lastSet.durationSeconds / 60) * 10) / 10),
                  distanceMiles:
                    previous.lastSet.distanceMiles === null ? "" : String(previous.lastSet.distanceMiles),
                }),
              ]
            : exercise.sets;
        return {
          ...exercise,
          name,
          kind,
          sets: nextSets,
          libraryOpen: false,
          libraryQuery: "",
        };
      }),
    }));
  }

  return (
    <div className="stack">
      {compactSets ? (
        <label className="session-line">
          <span>
            Log session · {formatSessionDate(draft.workoutDate)}
            {saveStatus === "saving" ? " · Saving…" : saveStatus === "saved" ? " · Saved" : ""}
          </span>
          <input
            className="session-date-input"
            type="date"
            value={draft.workoutDate}
            aria-label="Workout date"
            onChange={(event) => setDraft({ ...draft, workoutDate: event.target.value })}
            onClick={(event) => {
              try {
                event.currentTarget.showPicker();
              } catch {
                // Some browsers open the native picker from the tap itself.
              }
            }}
          />
        </label>
      ) : (
        <div className="card stack">
          <div className="spread">
            <strong>{heading}</strong>
            {lastWorkout && !draft.id && showTitleChoices ? (
              <button
                className="ghost"
                type="button"
                onClick={() => setDraft(draftFromWorkout(lastWorkout, true))}
              >
                Repeat last
              </button>
            ) : null}
          </div>
          {showTitleChoices ? (
            <>
              <label className="field">
                Workout name
                <input
                  type="text"
                  value={draft.title}
                  maxLength={80}
                  placeholder="Workout name"
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </label>
              <div className="chips">
                {titleChoices.map((title) => (
                  <button
                    key={title}
                    type="button"
                    className="chip"
                    aria-pressed={namesMatch(draft.title, title)}
                    onClick={() => setDraft({ ...draft, title })}
                  >
                    {title}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <label className="field">
            Date
            <input
              type="date"
              value={draft.workoutDate}
              onChange={(event) => setDraft({ ...draft, workoutDate: event.target.value })}
            />
          </label>
          <label className="field">
            Notes
            <textarea
              value={draft.notes}
              maxLength={2000}
              placeholder="Optional notes"
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          </label>
        </div>
      )}

      {draft.exercises.map((exercise) => {
        const query = exercise.libraryQuery.trim().toLowerCase();
        const saved = (library?.savedExercises ?? []).filter(
          (item) => query === "" || item.name.toLowerCase().includes(query),
        );
        const builtIn = (library?.exercises ?? []).filter(
          (item) => query === "" || item.name.toLowerCase().includes(query),
        );
        const customName = normalizeName(exercise.name);
        const isCustom =
          customName !== "" &&
          !findLibraryExercise(customName) &&
          !(library?.savedExercises ?? []).some((item) => namesMatch(item.name, customName));

        const doneCount = exercise.sets.filter((set) => set.completed).length;
        const allDone = exercise.sets.length > 0 && doneCount === exercise.sets.length;
        const exerciseOpen = !compactSets || expandedExerciseKey === exercise.key;

        if (compactSets && !exerciseOpen) {
          return (
            <button
              type="button"
              className="exercise-fold"
              key={exercise.key}
              aria-expanded={false}
              onClick={() => setExpandedExercise(exercise.key)}
            >
              <strong>{exercise.name || "Exercise"}</strong>
              <span className="exercise-fold-meta">
                <span className={`set-count${allDone ? " done" : ""}`}>
                  {doneCount}/{exercise.sets.length}
                  {allDone ? " ✓" : ""}
                </span>
                <span className="set-chevron" aria-hidden="true">
                  ▾
                </span>
              </span>
            </button>
          );
        }

        return (
          <article className="exercise" key={exercise.key}>
            {compactSets ? (
              <button
                type="button"
                className="exercise-fold open"
                aria-expanded={true}
                onClick={() => setExpandedExercise(null)}
              >
                <strong>{exercise.name || "Exercise"}</strong>
                <span className="exercise-fold-meta">
                  <span className={`set-count${allDone ? " done" : ""}`}>
                    {doneCount}/{exercise.sets.length}
                    {allDone ? " ✓" : ""}
                  </span>
                  <span className="set-chevron open" aria-hidden="true">
                    ▾
                  </span>
                </span>
              </button>
            ) : null}
            <div className="spread">
              <label className="field exercise-name-field">
                Exercise
                <input
                  className="exercise-name-input"
                  type="text"
                  value={exercise.name}
                  maxLength={80}
                  placeholder="Exercise name"
                  onChange={(event) => {
                    const name = event.target.value;
                    const match = findLibraryExercise(name);
                    updateExercise(exercise.key, {
                      name,
                      kind: match?.kind ?? exercise.kind,
                    });
                  }}
                />
              </label>
              <button
                type="button"
                className="danger"
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    exercises:
                      current.exercises.length === 1
                        ? [emptyExercise()]
                        : current.exercises.filter((item) => item.key !== exercise.key),
                  }))
                }
              >
                Remove
              </button>
            </div>
            {isCustom ? <p className="hint">Saved for next time.</p> : null}
            {exercise.sets.map((set, setIndex) => {
              const expanded =
                !compactSets ||
                (openSet?.exerciseKey === exercise.key && openSet.setKey === set.key);
              if (compactSets && !expanded) {
                return (
                  <div
                    className={`set-line${set.completed ? " done" : ""}`}
                    key={set.key}
                  >
                    <button
                      type="button"
                      className="set-line-main"
                      aria-expanded={false}
                      onClick={() => setOpenSet({ exerciseKey: exercise.key, setKey: set.key })}
                    >
                      <span>{setSummary(exercise.kind, set, setIndex)}</span>
                      <span className="set-chevron" aria-hidden="true">
                        ▾
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`set-check${set.completed ? " on" : ""}`}
                      aria-pressed={Boolean(set.completed)}
                      aria-label={set.completed ? `Uncheck set ${setIndex + 1}` : `Check set ${setIndex + 1}`}
                      onClick={() => {
                        const next = !set.completed;
                        updateSet(exercise.key, set.key, { completed: next });
                        if (next) onSetCompleted?.();
                      }}
                    >
                      ✓
                    </button>
                  </div>
                );
              }
              return (
              <div className={`set-card${compactSets ? " compact-open" : ""}`} key={set.key}>
                <div className="spread">
                  {compactSets ? (
                    <button
                      type="button"
                      className="set-line-main"
                      aria-expanded={true}
                      onClick={() => setOpenSet(null)}
                    >
                      <span>{setSummary(exercise.kind, set, setIndex)}</span>
                      <span className="set-chevron open" aria-hidden="true">
                        ▾
                      </span>
                    </button>
                  ) : (
                    <>
                      <strong className="set-label">Set {setIndex + 1}.</strong>
                      <button
                        type="button"
                        className="chip"
                        onClick={() =>
                          updateExercise(exercise.key, {
                            sets: [
                              ...exercise.sets.slice(0, setIndex + 1),
                              emptySet(set),
                              ...exercise.sets.slice(setIndex + 1),
                            ],
                          })
                        }
                      >
                        Copy
                      </button>
                    </>
                  )}
                </div>
                {exercise.kind === "strength" ? (
                  <div className="set-metrics">
                    <div className="metric">
                      <div className="metric-label">Weight (lbs)</div>
                      <div className="stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 5 pounds"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              weightLbs: bump(set.weightLbs, -5),
                            })
                          }
                        >
                          −5
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.weightLbs}
                          aria-label="Weight in pounds"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { weightLbs: event.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 5 pounds"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              weightLbs: bump(set.weightLbs, 5),
                            })
                          }
                        >
                          +5
                        </button>
                      </div>
                    </div>
                    <div className="metric">
                      <div className="metric-label">Reps</div>
                      <div className="stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 1 rep"
                          onClick={() =>
                            updateSet(exercise.key, set.key, { reps: bump(set.reps, -1) })
                          }
                        >
                          −1
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={set.reps}
                          aria-label="Reps"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { reps: event.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 1 rep"
                          onClick={() =>
                            updateSet(exercise.key, set.key, { reps: bump(set.reps, 1) })
                          }
                        >
                          +1
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="set-metrics">
                    <div className="metric">
                      <div className="metric-label">Minutes</div>
                      <div className="stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 1 minute"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              durationMin: bump(set.durationMin, -1),
                            })
                          }
                        >
                          −1
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.durationMin}
                          aria-label="Minutes"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { durationMin: event.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 1 minute"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              durationMin: bump(set.durationMin, 1),
                            })
                          }
                        >
                          +1
                        </button>
                      </div>
                    </div>
                    <div className="metric">
                      <div className="metric-label">Miles</div>
                      <div className="stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 0.1 miles"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              distanceMiles: bump(set.distanceMiles, -0.1),
                            })
                          }
                        >
                          −0.1
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step={0.1}
                          value={set.distanceMiles}
                          aria-label="Miles"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, {
                              distanceMiles: event.target.value,
                            })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 0.1 miles"
                          onClick={() =>
                            updateSet(exercise.key, set.key, {
                              distanceMiles: bump(set.distanceMiles, 0.1),
                            })
                          }
                        >
                          +0.1
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {compactSets ? (
                  <div className="set-open-actions">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => finishSet(exercise, set.key)}
                    >
                      Done
                    </button>
                    {exercise.sets.length > 1 ? (
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => {
                          updateExercise(exercise.key, {
                            sets: exercise.sets.filter((item) => item.key !== set.key),
                          });
                          setOpenSet(null);
                        }}
                      >
                        Delete set
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              );
            })}
            <div className="actions">
              <button
                type="button"
                className={compactSets ? "text-btn" : "ghost"}
                onClick={() =>
                  updateExercise(exercise.key, {
                    sets: [...exercise.sets, emptySet(exercise.sets[exercise.sets.length - 1])],
                  })
                }
              >
                {compactSets ? "+ Add set" : "Add set"}
              </button>
              {!compactSets && exercise.sets.length > 1 ? (
                <button
                  type="button"
                  className="chip"
                  onClick={() => updateExercise(exercise.key, { sets: exercise.sets.slice(0, -1) })}
                >
                  Remove set
                </button>
              ) : null}
            </div>
            <button
              type="button"
              className="ghost"
              onClick={() =>
                updateExercise(exercise.key, {
                  libraryOpen: !exercise.libraryOpen,
                  libraryQuery: "",
                })
              }
            >
              {exercise.libraryOpen ? "Hide library" : "Library"}
            </button>
            {exercise.libraryOpen ? (
              <div className="library">
                <input
                  type="text"
                  value={exercise.libraryQuery}
                  placeholder="Search exercises"
                  onChange={(event) =>
                    updateExercise(exercise.key, { libraryQuery: event.target.value })
                  }
                />
                {saved.length > 0 ? (
                  <div className="library-group">
                    <strong>Your exercises</strong>
                    <div className="library-list">
                      {saved.map((item) => (
                        <button
                          key={`saved-${item.name}`}
                          type="button"
                          className="library-item"
                          onClick={() => applyExerciseChoice(exercise.key, item.name, item.kind)}
                        >
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {EXERCISE_GROUPS.map((group) => {
                  const items = builtIn.filter((item) => item.group === group);
                  if (items.length === 0) return null;
                  return (
                    <div className="library-group" key={group}>
                      <strong>{group}</strong>
                      <div className="library-list">
                        {items.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            className="library-item"
                            onClick={() => applyExerciseChoice(exercise.key, item.name, item.kind)}
                          >
                            {item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div className="chips">
              <button
                type="button"
                className="chip"
                aria-pressed={exercise.kind === "strength"}
                onClick={() => updateExercise(exercise.key, { kind: "strength" })}
              >
                Strength
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={exercise.kind === "cardio"}
                onClick={() => updateExercise(exercise.key, { kind: "cardio" })}
              >
                Cardio
              </button>
            </div>
          </article>
        );
      })}

      <button
        type="button"
        className={compactSets ? "text-btn" : "ghost"}
        onClick={() => {
          const next = emptyExercise();
          setDraft((current) => ({
            ...current,
            exercises: [...current.exercises, next],
          }));
          if (compactSets) setExpandedExercise(next.key);
        }}
      >
        {compactSets ? "+ Add exercise" : "Add exercise"}
      </button>

      {compactSets ? (
        <div className="session-notes">
          {notesOpen || draft.notes ? (
            <textarea
              className="session-notes-input"
              value={draft.notes}
              maxLength={2000}
              placeholder="Optional notes"
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          ) : (
            <button type="button" className="text-btn" onClick={() => setNotesOpen(true)}>
              + Add note
            </button>
          )}
        </div>
      ) : null}

      <div className="savebar">
        <button type="button" className="primary" disabled={saving} onClick={onSave}>
          {saving ? "Saving…" : finishLabel ?? (draft.id ? "Save changes" : "Save workout")}
        </button>
      </div>
    </div>
  );
}
