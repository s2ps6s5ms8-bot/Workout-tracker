"use client";

import { useMemo, useRef, useState } from "react";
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
  const weekdaySaveChain = useRef(Promise.resolve());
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

  async function saveDraft() {
    if (!draft) return;
    setSaving(true);
    try {
      const response = await fetch(draft.id ? `/api/splits/${draft.id}` : "/api/splits", {
        method: draft.id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toInput(draft)),
      });
      if (!response.ok) throw new Error(await readError(response));
      await onChanged();
      setDraft(null);
      onMessage(draft.id ? "Split updated. Logged workouts were not changed." : "Split saved and activated.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save split.");
    } finally {
      setSaving(false);
    }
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
            <button type="button" className="chip" onClick={() => setDraft(null)}>
              Cancel
            </button>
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
                onClick={() =>
                  setDraft({
                    ...draft,
                    days: draft.days.length === 1 ? draft.days : draft.days.filter((item) => item.key !== day.key),
                  })
                }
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
            {day.exercises.map((exercise, exerciseIndex) => {
              const exerciseOpen = openExerciseKey === exercise.key;
              return (
              <div className={`split-builder-exercise${exerciseOpen ? " open" : ""}`} key={exercise.key}>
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
                {exerciseOpen ? (
              <div className="exercise">
                <div className="spread">
                  <strong>{normalizeName(exercise.name) || `Exercise ${exerciseIndex + 1}`}</strong>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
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
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
                <label className="field">
                  Exercise name
                  <input
                    type="text"
                    value={exercise.name}
                    maxLength={80}
                    placeholder="Type any exercise name"
                    list={`split-exercises-${exercise.key}`}
                    onChange={(event) => {
                      const name = event.target.value;
                      const match = findLibraryExercise(name);
                      setDraft({
                        ...draft,
                        days: draft.days.map((item) =>
                          item.key === day.key
                            ? {
                                ...item,
                                exercises: item.exercises.map((entry) =>
                                  entry.key === exercise.key
                                    ? { ...entry, name, kind: match?.kind ?? entry.kind }
                                    : entry,
                                ),
                              }
                            : item,
                        ),
                      });
                    }}
                  />
                  <datalist id={`split-exercises-${exercise.key}`}>
                    {libraryNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </label>
                <div className="chips">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={exercise.kind === "strength"}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        days: draft.days.map((item) =>
                          item.key === day.key
                            ? {
                                ...item,
                                exercises: item.exercises.map((entry) =>
                                  entry.key === exercise.key ? { ...entry, kind: "strength" } : entry,
                                ),
                              }
                            : item,
                        ),
                      })
                    }
                  >
                    Strength
                  </button>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={exercise.kind === "cardio"}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        days: draft.days.map((item) =>
                          item.key === day.key
                            ? {
                                ...item,
                                exercises: item.exercises.map((entry) =>
                                  entry.key === exercise.key ? { ...entry, kind: "cardio" } : entry,
                                ),
                              }
                            : item,
                        ),
                      })
                    }
                  >
                    Cardio
                  </button>
                </div>
                {exercise.sets.map((set, setIndex) => (
                  <div className="set-card" key={set.key}>
                    <strong className="set-label">Set {setIndex + 1}.</strong>
                    {exercise.kind === "strength" ? (
                      <div className="set-metrics">
                        <div className="metric">
                          <div className="metric-label">Weight (lbs)</div>
                          <div className="stepper">
                            <button
                              type="button"
                              className="step-btn"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, weightLbs: bump(row.weightLbs, -5) }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            >
                              −5
                            </button>
                            <input
                              type="number"
                              inputMode="decimal"
                              aria-label="Weight in pounds"
                              value={set.weightLbs}
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, weightLbs: event.target.value }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="step-btn"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, weightLbs: bump(row.weightLbs, 5) }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            >
                              +5
                            </button>
                          </div>
                        </div>
                        <div className="set-amp">&</div>
                        <div className="metric">
                          <div className="metric-label">Reps</div>
                          <div className="stepper">
                            <button
                              type="button"
                              className="step-btn"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, reps: bump(row.reps, -1) }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            >
                              −1
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              aria-label="Reps"
                              value={set.reps}
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, reps: event.target.value }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="step-btn"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  days: draft.days.map((item) =>
                                    item.key === day.key
                                      ? {
                                          ...item,
                                          exercises: item.exercises.map((entry) =>
                                            entry.key === exercise.key
                                              ? {
                                                  ...entry,
                                                  sets: entry.sets.map((row) =>
                                                    row.key === set.key
                                                      ? { ...row, reps: bump(row.reps, 1) }
                                                      : row,
                                                  ),
                                                }
                                              : entry,
                                          ),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            >
                              +1
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="set-metrics">
                        <label className="field">
                          Minutes
                          <input
                            type="number"
                            value={set.durationMin}
                            onChange={(event) =>
                              setDraft({
                                ...draft,
                                days: draft.days.map((item) =>
                                  item.key === day.key
                                    ? {
                                        ...item,
                                        exercises: item.exercises.map((entry) =>
                                          entry.key === exercise.key
                                            ? {
                                                ...entry,
                                                sets: entry.sets.map((row) =>
                                                  row.key === set.key
                                                    ? { ...row, durationMin: event.target.value }
                                                    : row,
                                                ),
                                              }
                                            : entry,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <div className="set-amp">&</div>
                        <label className="field">
                          Miles
                          <input
                            type="number"
                            value={set.distanceMiles}
                            onChange={(event) =>
                              setDraft({
                                ...draft,
                                days: draft.days.map((item) =>
                                  item.key === day.key
                                    ? {
                                        ...item,
                                        exercises: item.exercises.map((entry) =>
                                          entry.key === exercise.key
                                            ? {
                                                ...entry,
                                                sets: entry.sets.map((row) =>
                                                  row.key === set.key
                                                    ? { ...row, distanceMiles: event.target.value }
                                                    : row,
                                                ),
                                              }
                                            : entry,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="ghost"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      days: draft.days.map((item) =>
                        item.key === day.key
                          ? {
                              ...item,
                              exercises: item.exercises.map((entry) =>
                                entry.key === exercise.key
                                  ? {
                                      ...entry,
                                      sets: [...entry.sets, emptySet(entry.sets[entry.sets.length - 1])],
                                    }
                                  : entry,
                              ),
                            }
                          : item,
                      ),
                    })
                  }
                >
                  Add set
                </button>
              </div>
                ) : null}
              </div>
              );
            })}
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const exercise = emptyExercise();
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
        <button type="button" className="primary" disabled={saving} onClick={saveDraft}>
          {saving ? "Saving…" : "Save split"}
        </button>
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

  function openBuilder(next: DraftSplit, expandFirstDay = false) {
    setNewSplitOpen(false);
    setOpenDayKey(expandFirstDay ? next.days[0]?.key ?? null : null);
    setOpenExerciseKey(null);
    setDraft(next);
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

  function queueWeekdaySave(splitId: string, days: { id: string; weekdays: number[] }[]) {
    weekdaySaveChain.current = weekdaySaveChain.current
      .then(async () => {
        const response = await fetch(`/api/splits/${splitId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ days }),
        });
        if (!response.ok) throw new Error(await readError(response));
        await onChanged();
      })
      .catch((error: unknown) => {
        onError(error instanceof Error ? error.message : "Could not save weekdays.");
      });
  }

  function assignDraftWeekday(dayKey: string, weekday: number) {
    const current = draftRef.current;
    if (!current) return;
    const dayIndex = current.days.findIndex((day) => day.key === dayKey);
    const days = toggleWeekdayAssignment(current.days, dayIndex, weekday);
    const next = { ...current, days };
    draftRef.current = next;
    setDraft(next);
    if (!next.id) return;
    const payload = next.days.flatMap((day) => (day.id ? [{ id: day.id, weekdays: day.weekdays }] : []));
    if (payload.length > 0) queueWeekdaySave(next.id, payload);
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
