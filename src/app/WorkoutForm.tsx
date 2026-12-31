"use client";

import { useState } from "react";
import { ExerciseGrip, ReorderHint, reorderByKeys, useExerciseReorder } from "./exercise-reorder";
import { MusclePick } from "./MusclePick";
import { inferredMuscleForDay, needsMuscleChoice } from "@/lib/muscles";
import { shouldStartRestTimer } from "@/lib/rest-start";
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

function cleanNumeric(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length > 0 ? `${whole}.${rest.join("")}` : whole;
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
  dayName = null,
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
  dayName?: string | null;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [finishHint, setFinishHint] = useState(false);
  const [localExerciseKey, setLocalExerciseKey] = useState<string | null>(openExerciseKey);
  const checkedSetCount = draft.exercises.reduce(
    (count, exercise) => count + exercise.sets.filter((set) => set.completed).length,
    0,
  );

  const expandedExerciseKey = onOpenExercise ? openExerciseKey : localExerciseKey;
  const exerciseReorder = useExerciseReorder(
    draft.exercises.map((exercise) => exercise.key),
    (keys) => {
      setDraft((current) => ({
        ...current,
        exercises: reorderByKeys(current.exercises, keys),
      }));
    },
  );

  function setExpandedExercise(key: string | null) {
    setLocalExerciseKey(key);
    onOpenExercise?.(key);
  }

  function finishExercise(exercise: DraftExercise) {
    const nextSet = exercise.sets.find((item) => !item.completed);
    if (nextSet) {
      updateSet(exercise.key, nextSet.key, { completed: true });
      if (shouldStartRestTimer(exercise.sets, nextSet.key)) onSetCompleted?.();
      const remaining = exercise.sets.some((item) => item.key !== nextSet.key && !item.completed);
      if (remaining) return;
    }
    const index = draft.exercises.findIndex((item) => item.key === exercise.key);
    const nextExercise = draft.exercises[index + 1];
    if (nextExercise) setExpandedExercise(nextExercise.key);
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
    <div className="stack" data-reorder-group="workout">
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
            {saveStatus ? (
              <span className={`split-save-status${saveStatus === "saved" ? " saved" : ""}`}>
                {saveStatus === "saving" ? "Saving…" : "Saved ✓"}
              </span>
            ) : null}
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

      <ReorderHint exerciseCount={draft.exercises.length} />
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
            <div
              className={`exercise-reorder-row${exerciseReorder.draggingKey === exercise.key ? " dragging" : ""}`}
              key={exercise.key}
              data-exercise-key={exercise.key}
            >
              <ExerciseGrip
                dragging={exerciseReorder.draggingKey === exercise.key}
                {...exerciseReorder.gripProps(exercise.key)}
              />
              <button
                type="button"
                className="exercise-fold"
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
            </div>
          );
        }

        if (compactSets) {
          return (
            <article
              className={`exercise log-exercise-editor${exerciseReorder.draggingKey === exercise.key ? " dragging" : ""}`}
              key={exercise.key}
              data-exercise-key={exercise.key}
            >
              <div className="exercise-reorder-row">
              <ExerciseGrip
                dragging={exerciseReorder.draggingKey === exercise.key}
                {...exerciseReorder.gripProps(exercise.key)}
              />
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
              </div>
              <div className="split-exercise-toolbar">
                <input
                  className="exercise-name-input"
                  type="text"
                  value={exercise.name}
                  maxLength={80}
                  placeholder="Exercise name"
                  aria-label="Exercise name"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                    onChange={(event) => {
                    const name = event.target.value;
                    const match = findLibraryExercise(name);
                    const group = inferredMuscleForDay(name, match?.kind ?? exercise.kind, null, dayName ?? draft.title);
                    updateExercise(exercise.key, {
                      name,
                      kind: match?.kind ?? (group === "Other / Cardio" ? "cardio" : exercise.kind),
                      muscleGroup: group,
                    });
                  }}
                />
                <button
                  type="button"
                  className="text-btn split-remove-exercise"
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
              {needsMuscleChoice(exercise.name, exercise.kind, exercise.muscleGroup, dayName ?? draft.title) ? (
                <MusclePick
                  value={exercise.muscleGroup}
                  dayName={dayName ?? draft.title}
                  onPick={(group) =>
                    updateExercise(exercise.key, {
                      muscleGroup: group,
                      kind: group === "Other / Cardio" ? "cardio" : "strength",
                    })
                  }
                />
              ) : null}
              <div className="set-col-heads log">
                <span>Sets</span>
                <span>{exercise.kind === "strength" ? "Weight (lbs)" : "Min"}</span>
                <span>{exercise.kind === "strength" ? "Reps" : "Miles"}</span>
                <span />
                <span />
              </div>
              {exercise.sets.map((set, setIndex) => (
                <div className={`split-set-row log-set-row${set.completed ? " done" : ""}`} key={set.key}>
                  <span className="split-set-num">{setIndex + 1}</span>
                  {exercise.kind === "strength" ? (
                    <>
                      <div className="split-mini-stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 5 pounds"
                          onClick={() =>
                            updateSet(exercise.key, set.key, { weightLbs: bump(set.weightLbs, -5) })
                          }
                        >
                          −
                        </button>
                        <input
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.weightLbs}
                          aria-label="Weight in pounds"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { weightLbs: cleanNumeric(event.target.value) })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 5 pounds"
                          onClick={() =>
                            updateSet(exercise.key, set.key, { weightLbs: bump(set.weightLbs, 5) })
                          }
                        >
                          +
                        </button>
                      </div>
                      <div className="split-mini-stepper">
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Subtract 1 rep"
                          onClick={() => updateSet(exercise.key, set.key, { reps: bump(set.reps, -1) })}
                        >
                          −
                        </button>
                        <input
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={set.reps}
                          aria-label="Reps"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { reps: cleanNumeric(event.target.value) })
                          }
                        />
                        <button
                          type="button"
                          className="step-btn"
                          aria-label="Add 1 rep"
                          onClick={() => updateSet(exercise.key, set.key, { reps: bump(set.reps, 1) })}
                        >
                          +
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="split-mini-stepper">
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
                          −
                        </button>
                        <input
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.durationMin}
                          aria-label="Minutes"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { durationMin: cleanNumeric(event.target.value) })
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
                          +
                        </button>
                      </div>
                      <div className="split-mini-stepper">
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
                          −
                        </button>
                        <input
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.1}
                          value={set.distanceMiles}
                          aria-label="Miles"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { distanceMiles: cleanNumeric(event.target.value) })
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
                          +
                        </button>
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    className="split-set-remove"
                    aria-label={`Remove set ${setIndex + 1}`}
                    disabled={exercise.sets.length === 1}
                    onClick={() =>
                      updateExercise(exercise.key, {
                        sets:
                          exercise.sets.length === 1
                            ? exercise.sets
                            : exercise.sets.filter((item) => item.key !== set.key),
                      })
                    }
                  >
                    ✕
                  </button>
                  <button
                    type="button"
                    className={`log-set-check${set.completed ? " on" : ""}`}
                    aria-pressed={Boolean(set.completed)}
                    aria-label={set.completed ? `Uncheck set ${setIndex + 1}` : `Check set ${setIndex + 1}`}
                    onClick={() => {
                      const next = !set.completed;
                      updateSet(exercise.key, set.key, { completed: next });
                      if (next && shouldStartRestTimer(exercise.sets, set.key)) onSetCompleted?.();
                    }}
                  >
                    ✓
                  </button>
                </div>
              ))}
              <div className="log-set-actions">
                <button
                  type="button"
                  className="text-btn"
                  onClick={() =>
                    updateExercise(exercise.key, {
                      sets: [...exercise.sets, emptySet(exercise.sets[exercise.sets.length - 1])],
                    })
                  }
                >
                  + Add set
                </button>
                <button
                  type="button"
                  className="text-btn kind-switch"
                  onClick={() =>
                    updateExercise(exercise.key, {
                      kind: exercise.kind === "strength" ? "cardio" : "strength",
                    })
                  }
                >
                  {exercise.kind === "strength" ? "Cardio" : "Weights"}
                </button>
                <button type="button" className="text-btn log-set-done" onClick={() => finishExercise(exercise)}>
                  Done
                </button>
              </div>
              <button
                type="button"
                className="text-btn"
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
            </article>
          );
        }

        return (
          <article
            className={`exercise${exerciseReorder.draggingKey === exercise.key ? " dragging" : ""}`}
            key={exercise.key}
            data-exercise-key={exercise.key}
          >
            <div className="exercise-reorder-row">
              <ExerciseGrip
                dragging={exerciseReorder.draggingKey === exercise.key}
                {...exerciseReorder.gripProps(exercise.key)}
              />
              <strong>{exercise.name || "Exercise"}</strong>
            </div>
            <div className="spread">
              <label className="field exercise-name-field">
                Exercise
                <input
                  className="exercise-name-input"
                  type="text"
                  value={exercise.name}
                  maxLength={80}
                  placeholder="Exercise name"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                    onChange={(event) => {
                    const name = event.target.value;
                    const match = findLibraryExercise(name);
                    const group = inferredMuscleForDay(name, match?.kind ?? exercise.kind, null, dayName ?? draft.title);
                    updateExercise(exercise.key, {
                      name,
                      kind: match?.kind ?? (group === "Other / Cardio" ? "cardio" : exercise.kind),
                      muscleGroup: group,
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
            {needsMuscleChoice(exercise.name, exercise.kind, exercise.muscleGroup, dayName ?? draft.title) ? (
              <MusclePick
                value={exercise.muscleGroup}
                dayName={dayName ?? draft.title}
                onPick={(group) =>
                  updateExercise(exercise.key, {
                    muscleGroup: group,
                    kind: group === "Other / Cardio" ? "cardio" : "strength",
                  })
                }
              />
            ) : null}
            {exercise.sets.map((set, setIndex) => (
              <div className="set-card" key={set.key}>
                <div className="spread">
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
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.weightLbs}
                          aria-label="Weight in pounds"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { weightLbs: cleanNumeric(event.target.value) })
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
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={set.reps}
                          aria-label="Reps"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { reps: cleanNumeric(event.target.value) })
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
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.5}
                          value={set.durationMin}
                          aria-label="Minutes"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, { durationMin: cleanNumeric(event.target.value) })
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
                          type="text"
                          autoComplete="off"
                          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                          inputMode="decimal"
                          min={0}
                          step={0.1}
                          value={set.distanceMiles}
                          aria-label="Miles"
                          onChange={(event) =>
                            updateSet(exercise.key, set.key, {
                              distanceMiles: cleanNumeric(event.target.value),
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
              </div>
            ))}
            <div className="actions">
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  updateExercise(exercise.key, {
                    sets: [...exercise.sets, emptySet(exercise.sets[exercise.sets.length - 1])],
                  })
                }
              >
                Add set
              </button>
              {exercise.sets.length > 1 ? (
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
        {compactSets && finishHint && checkedSetCount === 0 ? (
          <p className="hint finish-hint">Check off at least one set first</p>
        ) : null}
        <button
          type="button"
          className={`primary${compactSets && checkedSetCount === 0 ? " dimmed" : ""}`}
          disabled={saving}
          aria-disabled={compactSets && checkedSetCount === 0}
          onClick={() => {
            if (compactSets && checkedSetCount === 0) {
              setFinishHint(true);
              return;
            }
            setFinishHint(false);
            onSave();
          }}
        >
          {saving ? "Saving…" : finishLabel ?? (draft.id ? "Save changes" : "Save workout")}
        </button>
      </div>
    </div>
  );
}
