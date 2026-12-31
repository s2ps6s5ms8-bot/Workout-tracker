"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExerciseGrip, ReorderHint, reorderByKeys, useExerciseReorder } from "./exercise-reorder";
import { MusclePick } from "./MusclePick";
import { inferredMuscleForDay, needsMuscleChoice } from "@/lib/muscles";
import { findLibraryExercise, normalizeName } from "@/lib/library";
import { SPLIT_TEMPLATES, blankSplit } from "@/lib/split-templates";
import { WEEKDAY_PILLS, formatWeekdays, toggleWeekdayAssignment } from "@/lib/weekdays";
import type {
  ExerciseKind,
  LibraryPayload,
  SetInput,
  Split,
  SplitInput,
} from "@/lib/types";

type DraftSet = {
  key: string;
  reps: string;
  weightLbs: string;
  durationMin: string;
  distanceMiles: string;
};

type DraftExercise = {
  key: string;
  name: string;
  kind: ExerciseKind;
  muscleGroup?: string | null;
  sets: DraftSet[];
};

type DraftDay = {
  key: string;
  id?: string;
  name: string;
  weekdays: number[];
  exercises: DraftExercise[];
};

type DraftSplit = {
  id?: string;
  name: string;
  days: DraftDay[];
};

function cleanNumeric(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length > 0 ? `${whole}.${rest.join("")}` : whole;
}

function uid(): string {
  return crypto.randomUUID();
}

function emptySet(from?: Partial<DraftSet>): DraftSet {
  return {
    key: uid(),
    reps: from?.reps ?? "8",
    weightLbs: from?.weightLbs ?? "",
    durationMin: from?.durationMin ?? "",
    distanceMiles: from?.distanceMiles ?? "",
  };
}

function emptyExercise(): DraftExercise {
  return {
    key: uid(),
    name: "",
    kind: "strength",
    sets: [emptySet(), emptySet(), emptySet()],
  };
}

function numOrNull(value: string, integer = false): number | null {
  if (value.trim() === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return integer ? Math.round(num) : num;
}

function bump(value: string, delta: number, min = 0): string {
  const current = value.trim() === "" ? 0 : Number(value);
  const next = Math.max(min, (Number.isFinite(current) ? current : 0) + delta);
  return String(Math.round(next * 10) / 10);
}

function setFromDraft(set: DraftSet, kind: ExerciseKind): SetInput {
  if (kind === "cardio") {
    const minutes = numOrNull(set.durationMin);
    return {
      reps: null,
      weightLbs: null,
      durationSeconds: minutes === null ? null : Math.round(minutes * 60),
      distanceMiles: numOrNull(set.distanceMiles),
    };
  }
  return {
    reps: numOrNull(set.reps, true),
    weightLbs: numOrNull(set.weightLbs),
    durationSeconds: null,
    distanceMiles: null,
  };
}

function draftFromInput(input: SplitInput, id?: string): DraftSplit {
  return {
    id,
    name: input.name,
    days: input.days.map((day) => ({
      key: uid(),
      name: day.name,
      weekdays: day.weekdays ?? [],
      exercises: day.exercises.map((exercise) => ({
        key: uid(),
        name: exercise.name,
        kind: exercise.kind,
        muscleGroup: exercise.muscleGroup ?? null,
        sets: exercise.sets.map((set) =>
          emptySet({
            reps: set.reps === null ? "" : String(set.reps),
            weightLbs: set.weightLbs === null ? "" : String(set.weightLbs),
            durationMin:
              set.durationSeconds === null ? "" : String(Math.round((set.durationSeconds / 60) * 10) / 10),
            distanceMiles: set.distanceMiles === null ? "" : String(set.distanceMiles),
          }),
        ),
      })),
    })),
  };
}

function draftFromSplit(split: Split): DraftSplit {
  const draft = draftFromInput(
    {
      name: split.name,
      days: split.days.map((day) => ({
        name: day.name,
        weekdays: day.weekdays ?? [],
        exercises: day.exercises.map((exercise) => ({
          name: exercise.name,
          kind: exercise.kind,
          muscleGroup: exercise.muscleGroup ?? null,
          sets: exercise.sets.map((set) => ({
            reps: set.reps,
            weightLbs: set.weightLbs,
            durationSeconds: set.durationSeconds,
            distanceMiles: set.distanceMiles,
          })),
        })),
      })),
    },
    split.id,
  );
  return {
    ...draft,
    days: draft.days.map((day, index) => ({ ...day, id: split.days[index]?.id })),
  };
}

function toInput(draft: DraftSplit): SplitInput {
  return {
    name: draft.name,
    days: draft.days.map((day) => ({
      name: day.name,
      weekdays: day.weekdays,
      exercises: day.exercises.map((exercise) => ({
        name: exercise.name,
        kind: exercise.kind,
        muscleGroup: exercise.muscleGroup ?? null,
        sets: exercise.sets.map((set) => setFromDraft(set, exercise.kind)),
      })),
    })),
  };
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
}

export function SplitsPanel({
  splits,
  library,
  onChanged,
  onStartDay,
  onError,
  onMessage,
}: {
  splits: Split[];
  library: LibraryPayload | null;
  onChanged: () => Promise<void>;
  onStartDay: (split: Split, dayId: string) => void;
  onError: (message: string) => void;
  onMessage: (message: string) => void;
}) {
  const [draft, setDraft] = useState<DraftSplit | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Split | null>(null);
  const [activeOpen, setActiveOpen] = useState(false);
  const [newSplitOpen, setNewSplitOpen] = useState(false);
  const [peekSplitId, setPeekSplitId] = useState<string | null>(null);
  const [openDayKey, setOpenDayKey] = useState<string | null>(null);
  const [openExerciseKey, setOpenExerciseKey] = useState<string | null>(null);
  const [editSaveStatus, setEditSaveStatus] = useState<"saving" | "saved" | null>(null);
  const splitSaveChain = useRef(Promise.resolve());
  const splitSaveTimer = useRef<number | null>(null);
  const skipSplitSave = useRef(false);
  const immediateSplitSave = useRef(false);
  const lastGoodDraft = useRef<DraftSplit | null>(null);
  const draftRef = useRef<DraftSplit | null>(null);
  draftRef.current = draft;
  const active = splits.find((split) => split.isActive) ?? null;
  const savedSplits = splits.filter((split) => !split.isActive);

  const libraryNames = useMemo(
    () => [
      ...(library?.savedExercises ?? []).map((item) => item.name),
      ...(library?.exercises ?? []).map((item) => item.name),
    ],
    [library],
  );

  const openDay = draft?.days.find((day) => day.key === openDayKey) ?? null;
  const exerciseReorder = useExerciseReorder(
    openDay?.exercises.map((exercise) => exercise.key) ?? [],
    (keys) => {
      const current = draftRef.current;
      if (!current || !openDayKey) return;
      immediateSplitSave.current = true;
      const next = {
        ...current,
        days: current.days.map((day) =>
          day.key === openDayKey ? { ...day, exercises: reorderByKeys(day.exercises, keys) } : day,
        ),
      };
      draftRef.current = next;
      setDraft(next);
    },
  );

  useEffect(() => {
    if (!draft?.id) return;
    if (skipSplitSave.current) {
      skipSplitSave.current = false;
      lastGoodDraft.current = draft;
      return;
    }
    if (immediateSplitSave.current) {
      immediateSplitSave.current = false;
      scheduleSplitSave(true);
      return;
    }
    scheduleSplitSave(false);
    // Save whenever the edit draft changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  useEffect(() => {
    function flush() {
      if (draftRef.current?.id) void flushSplitSave();
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") flush();
    }
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Flush uses the latest draft ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function savableDraft(current: DraftSplit): DraftSplit {
    const fallback = lastGoodDraft.current;
    return {
      ...current,
      name: current.name.trim() || fallback?.name || current.name,
      days: current.days.map((day, dayIndex) => ({
        ...day,
        name: day.name.trim() || fallback?.days[dayIndex]?.name || day.name || `Day ${dayIndex + 1}`,
        exercises: day.exercises.map((exercise, exerciseIndex) => ({
          ...exercise,
          name:
            exercise.name.trim() ||
            fallback?.days[dayIndex]?.exercises[exerciseIndex]?.name ||
            exercise.name ||
            `Exercise ${exerciseIndex + 1}`,
        })),
      })),
    };
  }

  function queueSplitSave() {
    const run = async () => {
      const current = draftRef.current;
      if (!current?.id) return;
      const payload = savableDraft(current);
      if (!payload.name.trim() || payload.days.some((day) => !day.name.trim() || day.exercises.some((exercise) => !exercise.name.trim()))) {
        return;
      }
      setEditSaveStatus("saving");
      try {
        const response = await fetch(`/api/splits/${current.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(toInput(payload)),
        });
        if (!response.ok) throw new Error(await readError(response));
        lastGoodDraft.current = payload;
        await onChanged();
        setEditSaveStatus("saved");
      } catch (error) {
        setEditSaveStatus(null);
        onError(error instanceof Error ? error.message : "Could not save split.");
      }
    };
    const next = splitSaveChain.current.then(run, run);
    splitSaveChain.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function scheduleSplitSave(immediate = false) {
    if (!draftRef.current?.id) return;
    if (splitSaveTimer.current) window.clearTimeout(splitSaveTimer.current);
    if (immediate) {
      void queueSplitSave();
      return;
    }
    setEditSaveStatus("saving");
    splitSaveTimer.current = window.setTimeout(() => {
      void queueSplitSave();
    }, 450);
  }

  async function flushSplitSave() {
    if (splitSaveTimer.current) {
      window.clearTimeout(splitSaveTimer.current);
      splitSaveTimer.current = null;
    }
    await queueSplitSave();
  }

  async function saveDraft() {
    if (!draft) return;
    setSaving(true);
    try {
      const response = await fetch("/api/splits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toInput(savableDraft(draft))),
      });
      if (!response.ok) throw new Error(await readError(response));
      await onChanged();
      setDraft(null);
      onMessage("Split saved and activated.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save split.");
    } finally {
      setSaving(false);
    }
  }

  async function finishEditing() {
    if (draftRef.current?.id) await flushSplitSave();
    setDraft(null);
    setEditSaveStatus(null);
  }

  async function activate(id: string) {
    const response = await fetch(`/api/splits/${id}/activate`, { method: "POST" });
    if (!response.ok) {
      onError(await readError(response));
      return;
    }
    await onChanged();
    onMessage("Split activated.");
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const response = await fetch(`/api/splits/${pendingDelete.id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      onError(await readError(response));
      return;
    }
    setPendingDelete(null);
    if (draft?.id === pendingDelete.id) setDraft(null);
    await onChanged();
    onMessage("Split deleted. Logged workouts were kept.");
  }

  if (draft) {
    return (
      <section className="stack">
        <div className="card stack">
          <div className="spread">
            <strong>{draft.id ? "Edit split" : "New split"}</strong>
            <div className="split-edit-actions">
              {draft.id && editSaveStatus ? (
                <span className={`split-save-status${editSaveStatus === "saved" ? " saved" : ""}`}>
                  {editSaveStatus === "saving" ? "Saving…" : "Saved ✓"}
                </span>
              ) : null}
              <button
                type="button"
                className="chip"
                onClick={() => {
                  if (draft.id) void finishEditing();
                  else setDraft(null);
                }}
              >
                {draft.id ? "Done" : "Cancel"}
              </button>
            </div>
          </div>
          <label className="field">
            Split name
            <input
              type="text"
              value={draft.name}
              maxLength={80}
              placeholder="Type any split name"
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <p className="hint">Editing a split leaves logged workouts unchanged.</p>
        </div>

        {draft.days.map((day, dayIndex) => {
          const dayOpen = openDayKey === day.key;
          return (
          <article className={`card split-builder-day${dayOpen ? " open" : ""}`} key={day.key}>
            <div className="split-builder-day-head">
              <button
                type="button"
                className="split-builder-day-toggle"
                aria-expanded={dayOpen}
                onClick={() => {
                  setOpenDayKey(dayOpen ? null : day.key);
                  setOpenExerciseKey(null);
                }}
              >
                <span className="split-builder-day-copy">
                  <strong>{day.name.trim() || `Day ${dayIndex + 1}`}</strong>
                  <span>
                    {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="split-chevron" aria-hidden="true">
                  {dayOpen ? "▴" : "▾"}
                </span>
              </button>
              {weekdayPicker(day)}
            </div>
            {dayOpen ? (
            <div className="stack split-builder-day-body">
            <div className="spread">
              <strong>Day {dayIndex + 1}</strong>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  immediateSplitSave.current = true;
                  setDraft({
                    ...draft,
                    days: draft.days.length === 1 ? draft.days : draft.days.filter((item) => item.key !== day.key),
                  });
                }}
              >
                Remove day
              </button>
            </div>
            <label className="field">
              Day name
              <input
                type="text"
                value={day.name}
                maxLength={80}
                placeholder="Push, Upper, or any name"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    days: draft.days.map((item) =>
                      item.key === day.key ? { ...item, name: event.target.value } : item,
                    ),
                  })
                }
              />
            </label>
            <div className="exercise-reorder-list" data-reorder-group={day.key}>
            <ReorderHint exerciseCount={day.exercises.length} />
            {day.exercises.map((exercise, exerciseIndex) => {
              const exerciseOpen = openExerciseKey === exercise.key;
              return (
              <div
                className={`split-builder-exercise${exerciseOpen ? " open" : ""}${exerciseReorder.draggingKey === exercise.key ? " dragging" : ""}`}
                key={exercise.key}
                data-exercise-key={exercise.key}
              >
                <div className="exercise-reorder-row">
                <ExerciseGrip dragging={exerciseReorder.draggingKey === exercise.key} {...exerciseReorder.gripProps(exercise.key)} />
                <button
                  type="button"
                  className="split-exercise-fold"
                  aria-expanded={exerciseOpen}
                  onClick={() => setOpenExerciseKey(exerciseOpen ? null : exercise.key)}
                >
                  <strong>{normalizeName(exercise.name) || `Exercise ${exerciseIndex + 1}`}</strong>
                  <span>{exerciseSummary(exercise)}</span>
                  <span className="split-chevron" aria-hidden="true">
                    {exerciseOpen ? "▴" : "▾"}
                  </span>
                </button>
                </div>
                {exerciseOpen ? (
              <div className="exercise split-exercise-editor">
                <div className="split-exercise-toolbar">
                  <input
                    className="exercise-name-input"
                    type="text"
                    value={exercise.name}
                    maxLength={80}
                    placeholder="Exercise name"
                    aria-label="Exercise name"
                    list={`split-exercises-${exercise.key}`}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
                    onChange={(event) => {
                      const name = event.target.value;
                      const match = findLibraryExercise(name);
                      const recent = (library?.recent ?? []).find(
                        (item) => item.name.trim().toLowerCase() === name.trim().toLowerCase(),
                      );
                      const group = inferredMuscleForDay(
                        name,
                        match?.kind ?? recent?.kind ?? exercise.kind,
                        recent?.muscleGroup ?? null,
                        day.name,
                      );
                      updateDraftExercise(day.key, exercise.key, (entry) => ({
                        ...entry,
                        name,
                        kind: match?.kind ?? recent?.kind ?? (group === "Other / Cardio" ? "cardio" : entry.kind),
                        muscleGroup: group,
                        sets:
                          recent?.lastSets && recent.lastSets.length > 0
                            ? recent.lastSets.map((set) =>
                                emptySet({
                                  reps: set.reps === null ? "" : String(set.reps),
                                  weightLbs: set.weightLbs === null ? "" : String(set.weightLbs),
                                  durationMin:
                                    set.durationSeconds === null
                                      ? ""
                                      : String(Math.round((set.durationSeconds / 60) * 10) / 10),
                                  distanceMiles: set.distanceMiles === null ? "" : String(set.distanceMiles),
                                }),
                              )
                            : entry.sets,
                      }));
                    }}
                  />
                  <datalist id={`split-exercises-${exercise.key}`}>
                    {libraryNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    className="text-btn split-remove-exercise"
                    onClick={() => {
                      immediateSplitSave.current = true;
                      setDraft({
                        ...draft,
                        days: draft.days.map((item) =>
                          item.key === day.key
                            ? {
                                ...item,
                                exercises:
                                  item.exercises.length === 1
                                    ? item.exercises
                                    : item.exercises.filter((entry) => entry.key !== exercise.key),
                              }
                            : item,
                        ),
                      });
                    }}
                  >
                    Remove
                  </button>
                </div>
                {needsMuscleChoice(exercise.name, exercise.kind, exercise.muscleGroup, day.name) ? (
                  <MusclePick
                    value={exercise.muscleGroup}
                    dayName={day.name}
                    onPick={(group) =>
                      updateDraftExercise(day.key, exercise.key, (entry) => ({
                        ...entry,
                        muscleGroup: group,
                        kind: group === "Other / Cardio" ? "cardio" : "strength",
                      }))
                    }
                  />
                ) : null}
                <div className="set-col-heads">
                  <span>Sets</span>
                  <span>{exercise.kind === "strength" ? "Weight (lbs)" : "Min"}</span>
                  <span>{exercise.kind === "strength" ? "Reps" : "Miles"}</span>
                  <span />
                </div>
                {exercise.sets.map((set, setIndex) => (
                  <div className="split-set-row" key={set.key}>
                    <span className="split-set-num">{setIndex + 1}</span>
                    {exercise.kind === "strength" ? (
                      <>
                        <div className="split-mini-stepper">
                          <button
                            type="button"
                            className="step-btn"
                            aria-label="Subtract 5 pounds"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                weightLbs: bump(set.weightLbs, -5),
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
                            aria-label="Weight in pounds"
                            value={set.weightLbs}
                            onChange={(event) =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                weightLbs: cleanNumeric(event.target.value),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="step-btn"
                            aria-label="Add 5 pounds"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                weightLbs: bump(set.weightLbs, 5),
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
                            aria-label="Subtract 1 rep"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                reps: bump(set.reps, -1),
                              })
                            }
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
                            aria-label="Reps"
                            value={set.reps}
                            onChange={(event) =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                reps: cleanNumeric(event.target.value),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="step-btn"
                            aria-label="Add 1 rep"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                reps: bump(set.reps, 1),
                              })
                            }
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
                              updateDraftSet(day.key, exercise.key, set.key, {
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
                            aria-label="Minutes"
                            value={set.durationMin}
                            onChange={(event) =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                durationMin: cleanNumeric(event.target.value),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="step-btn"
                            aria-label="Add 1 minute"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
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
                              updateDraftSet(day.key, exercise.key, set.key, {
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
                            aria-label="Miles"
                            value={set.distanceMiles}
                            onChange={(event) =>
                              updateDraftSet(day.key, exercise.key, set.key, {
                                distanceMiles: cleanNumeric(event.target.value),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="step-btn"
                            aria-label="Add 0.1 miles"
                            onClick={() =>
                              updateDraftSet(day.key, exercise.key, set.key, {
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
                      onClick={() => {
                        immediateSplitSave.current = true;
                        updateDraftExercise(day.key, exercise.key, (entry) => ({
                          ...entry,
                          sets:
                            entry.sets.length === 1
                              ? entry.sets
                              : entry.sets.filter((row) => row.key !== set.key),
                        }));
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <div className="log-set-actions">
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      immediateSplitSave.current = true;
                      updateDraftExercise(day.key, exercise.key, (entry) => ({
                        ...entry,
                        sets: [...entry.sets, emptySet(entry.sets[entry.sets.length - 1])],
                      }));
                    }}
                  >
                    + Add set
                  </button>
                  <button
                    type="button"
                    className="text-btn kind-switch"
                    onClick={() => {
                      immediateSplitSave.current = true;
                      updateDraftExercise(day.key, exercise.key, (entry) => ({
                        ...entry,
                        kind: entry.kind === "strength" ? "cardio" : "strength",
                      }));
                    }}
                  >
                    {exercise.kind === "strength" ? "Cardio" : "Weights"}
                  </button>
                </div>
              </div>
                ) : null}
              </div>
              );
            })}
            </div>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const exercise = emptyExercise();
                immediateSplitSave.current = true;
                setDraft({
                  ...draft,
                  days: draft.days.map((item) =>
                    item.key === day.key ? { ...item, exercises: [...item.exercises, exercise] } : item,
                  ),
                });
                setOpenExerciseKey(exercise.key);
              }}
            >
              + Add exercise
            </button>
            </div>
            ) : null}
          </article>
          );
        })}

        <button
          type="button"
          className="ghost"
          onClick={() => {
            const day = {
              key: uid(),
              name: `Day ${draft.days.length + 1}`,
              weekdays: [],
              exercises: [emptyExercise()],
            };
            immediateSplitSave.current = true;
            setDraft({
              ...draft,
              days: [...draft.days, day],
            });
            setOpenDayKey(day.key);
            setOpenExerciseKey(null);
          }}
        >
          + Add day
        </button>
        {draft.id ? null : (
          <button type="button" className="primary" disabled={saving} onClick={saveDraft}>
            {saving ? "Saving…" : "Create split"}
          </button>
        )}
        {draft.id ? (
          <button
            type="button"
            className="danger split-delete-quiet"
            onClick={() => {
              const current = splits.find((split) => split.id === draft.id);
              if (current) setPendingDelete(current);
            }}
          >
            Delete split
          </button>
        ) : null}

        {pendingDelete ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal">
              <strong>Delete {pendingDelete.name}?</strong>
              <p className="muted">Logged workouts stay in Past workouts.</p>
              <div className="actions">
                <button type="button" className="chip" onClick={() => setPendingDelete(null)}>
                  Cancel
                </button>
                <button type="button" className="danger" onClick={confirmDelete}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  function updateDraftExercise(
    dayKey: string,
    exerciseKey: string,
    updater: (exercise: DraftExercise) => DraftExercise,
  ) {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        days: current.days.map((day) =>
          day.key === dayKey
            ? {
                ...day,
                exercises: day.exercises.map((exercise) =>
                  exercise.key === exerciseKey ? updater(exercise) : exercise,
                ),
              }
            : day,
        ),
      };
    });
  }

  function updateDraftSet(
    dayKey: string,
    exerciseKey: string,
    setKey: string,
    patch: Partial<DraftSet>,
  ) {
    updateDraftExercise(dayKey, exerciseKey, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, ...patch } : set)),
    }));
  }

  function openBuilder(next: DraftSplit, expandFirstDay = false) {
    const stamped = {
      ...next,
      days: next.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((exercise) => ({
          ...exercise,
          muscleGroup: inferredMuscleForDay(exercise.name, exercise.kind, exercise.muscleGroup, day.name),
        })),
      })),
    };
    setNewSplitOpen(false);
    setOpenDayKey(expandFirstDay ? stamped.days[0]?.key ?? null : null);
    setOpenExerciseKey(null);
    const muscleChanged = stamped.days.some((day, dayIndex) =>
      day.exercises.some(
        (exercise, exerciseIndex) =>
          (exercise.muscleGroup ?? null) !== (next.days[dayIndex]?.exercises[exerciseIndex]?.muscleGroup ?? null),
      ),
    );
    skipSplitSave.current = Boolean(stamped.id) && !muscleChanged;
    setEditSaveStatus(null);
    lastGoodDraft.current = stamped;
    setDraft(stamped);
  }

  function exerciseSummary(exercise: DraftExercise) {
    if (exercise.kind === "cardio") return "Cardio";
    const weight = exercise.sets.find((set) => set.weightLbs.trim() !== "")?.weightLbs;
    const sets = `${exercise.sets.length} set${exercise.sets.length === 1 ? "" : "s"}`;
    return weight ? `${sets} · ${weight} lbs` : sets;
  }

  function dayCountLabel(count: number) {
    return `${count} day${count === 1 ? "" : "s"}`;
  }

  function assignDraftWeekday(dayKey: string, weekday: number) {
    const current = draftRef.current;
    if (!current) return;
    const dayIndex = current.days.findIndex((day) => day.key === dayKey);
    const days = toggleWeekdayAssignment(current.days, dayIndex, weekday);
    const next = { ...current, days };
    draftRef.current = next;
    immediateSplitSave.current = true;
    setDraft(next);
  }

  function weekdayPicker(day: DraftDay) {
    return (
      <div
        className="weekday-row"
        role="group"
        aria-label={`${day.name || "Workout day"} weekdays`}
        onClick={(event) => event.stopPropagation()}
      >
        {WEEKDAY_PILLS.map((pill) => {
          const on = day.weekdays.includes(pill.id);
          return (
            <button
              key={`${day.key}-${pill.id}`}
              type="button"
              className={`weekday-pill${on ? " on" : ""}`}
              aria-pressed={on}
              aria-label={pill.label}
              onClick={(event) => {
                event.stopPropagation();
                assignDraftWeekday(day.key, pill.id);
              }}
            >
              {pill.short}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <section className="stack splits-panel">
      {active ? (
        <div className={`card split-fold${activeOpen ? " open" : ""}`}>
          <div className="split-fold-head">
            <button
              type="button"
              className="split-fold-toggle"
              aria-expanded={activeOpen}
              onClick={() => setActiveOpen((open) => !open)}
            >
              <span className="eyebrow">Active split</span>
              <strong>{active.name}</strong>
              <span className="split-fold-meta">{dayCountLabel(active.days.length)}</span>
            </button>
            <button
              type="button"
              className="chip"
              onClick={(event) => {
                event.stopPropagation();
                openBuilder(draftFromSplit(active));
              }}
            >
              Edit
            </button>
            <span className="split-chevron" aria-hidden="true">
              {activeOpen ? "▴" : "▾"}
            </span>
          </div>
          {activeOpen ? (
            <div className="split-fold-body">
              {active.days.map((day) => (
                <button
                  key={day.id}
                  type="button"
                  className="split-day-preview"
                  onClick={() => onStartDay(active, day.id)}
                >
                  <span className="split-day-preview-head">
                    <strong>{day.name}</strong>
                    <span>
                      {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="split-day-exercises">
                    {day.exercises.map((exercise) => exercise.name).join(" · ") || "No exercises yet"}
                  </span>
                  {formatWeekdays(day.weekdays) ? (
                    <span className="split-weekday-tag">{formatWeekdays(day.weekdays)}</span>
                  ) : null}
                </button>
              ))}
              <button type="button" className="danger split-delete-quiet" onClick={() => setPendingDelete(active)}>
                Delete
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="card empty">No active split yet.</div>
      )}

      <div className={`card split-fold${newSplitOpen ? " open" : ""}`}>
        <button
          type="button"
          className="split-fold-toggle split-new-toggle"
          aria-expanded={newSplitOpen}
          onClick={() => setNewSplitOpen((open) => !open)}
        >
          <strong>+ New split</strong>
          <span className="split-chevron" aria-hidden="true">
            {newSplitOpen ? "▴" : "▾"}
          </span>
        </button>
        {newSplitOpen ? (
          <div className="split-fold-body split-presets">
            {SPLIT_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                className="split-preset"
                onClick={() => openBuilder(draftFromInput(template.split))}
              >
                {template.label}
              </button>
            ))}
            <button type="button" className="split-preset" onClick={() => openBuilder(draftFromInput(blankSplit()), true)}>
              Custom split
            </button>
          </div>
        ) : null}
      </div>

      {savedSplits.length > 0 ? (
        <div className="stack">
          <strong className="splits-saved-label">Saved splits</strong>
          {savedSplits.map((split) => {
            const open = peekSplitId === split.id;
            return (
              <article className={`card split-fold${open ? " open" : ""}`} key={split.id}>
                <button
                  type="button"
                  className="split-fold-toggle split-saved-toggle"
                  aria-expanded={open}
                  onClick={() => setPeekSplitId((current) => (current === split.id ? null : split.id))}
                >
                  <span className="split-saved-copy">
                    <strong>{split.name}</strong>
                    <span className="split-fold-meta">{dayCountLabel(split.days.length)}</span>
                  </span>
                  <span className="split-chevron" aria-hidden="true">
                    {open ? "▴" : "▾"}
                  </span>
                </button>
                {open ? (
                  <div className="split-fold-body">
                    {split.days.map((day) => (
                      <div className="split-day-preview static" key={day.id}>
                        <span className="split-day-preview-head">
                          <strong>{day.name}</strong>
                          <span>
                            {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span className="split-day-exercises">
                          {day.exercises.map((exercise) => exercise.name).join(" · ") || "No exercises yet"}
                        </span>
                        {formatWeekdays(day.weekdays) ? (
                          <span className="split-weekday-tag">{formatWeekdays(day.weekdays)}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="actions split-saved-actions">
                  <button type="button" className="ghost" onClick={() => activate(split.id)}>
                    Set active
                  </button>
                  <button type="button" className="chip" onClick={() => openBuilder(draftFromSplit(split))}>
                    Edit
                  </button>
                  <button type="button" className="danger" onClick={() => setPendingDelete(split)}>
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {pendingDelete ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <strong>Delete {pendingDelete.name}?</strong>
            <p className="muted">Logged workouts stay in Past workouts.</p>
            <div className="actions">
              <button type="button" className="chip" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button type="button" className="danger" onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
