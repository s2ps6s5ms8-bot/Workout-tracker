"use client";

import { useMemo, useState } from "react";
import { findLibraryExercise, normalizeName } from "@/lib/library";
import { SPLIT_TEMPLATES, blankSplit } from "@/lib/split-templates";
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
  name: string;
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
  return draftFromInput(
    {
      name: split.name,
      days: split.days.map((day) => ({
        name: day.name,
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
}

function toInput(draft: DraftSplit): SplitInput {
  return {
    name: draft.name,
    days: draft.days.map((day) => ({
      name: day.name,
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
  const active = splits.find((split) => split.isActive) ?? null;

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
          <p className="hint">Rename it anytime. Editing a split does not change logged workouts.</p>
        </div>

        {draft.days.map((day, dayIndex) => (
          <article className="card stack" key={day.key}>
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
            {day.exercises.map((exercise, exerciseIndex) => (
              <div className="exercise" key={exercise.key}>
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
            ))}
            <button
              type="button"
              className="ghost"
              onClick={() =>
                setDraft({
                  ...draft,
                  days: draft.days.map((item) =>
                    item.key === day.key ? { ...item, exercises: [...item.exercises, emptyExercise()] } : item,
                  ),
                })
              }
            >
              Add exercise
            </button>
          </article>
        ))}

        <button
          type="button"
          className="ghost"
          onClick={() =>
            setDraft({
              ...draft,
              days: [...draft.days, { key: uid(), name: `Day ${draft.days.length + 1}`, exercises: [emptyExercise()] }],
            })
          }
        >
          Add workout day
        </button>
        <button type="button" className="primary" disabled={saving} onClick={saveDraft}>
          {saving ? "Saving…" : "Save split"}
        </button>

        {pendingDelete ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal">
              <strong>Delete {pendingDelete.name}?</strong>
              <p className="muted">Logged workouts stay in History.</p>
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

  return (
    <section className="stack">
      {active ? (
        <div className="card stack">
          <div className="spread">
            <div>
              <strong>Active split</strong>
              <h2>{active.name}</h2>
            </div>
            <button type="button" className="chip" onClick={() => setDraft(draftFromSplit(active))}>
              Edit
            </button>
          </div>
          <p className="hint">Tap a day to start that workout with its exercises already filled in.</p>
          <div className="day-grid">
            {active.days.map((day) => (
              <button
                key={day.id}
                type="button"
                className="day-start"
                onClick={() => onStartDay(active, day.id)}
              >
                <strong>Start {day.name}</strong>
                <span>
                  {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="card empty">No active split yet. Create one to start workouts faster.</div>
      )}

      <div className="card stack">
        <strong>New split</strong>
        <p className="hint">Start from a common split, or type your own days and exercises.</p>
        <div className="chips">
          {SPLIT_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className="chip"
              onClick={() => setDraft(draftFromInput(template.split))}
            >
              {template.label}
            </button>
          ))}
          <button type="button" className="chip" onClick={() => setDraft(draftFromInput(blankSplit()))}>
            Custom split
          </button>
        </div>
      </div>

      <div className="stack">
        <strong>Saved splits</strong>
        {splits.length === 0 ? (
          <div className="card empty">Saved splits will show up here.</div>
        ) : (
          splits.map((split) => (
            <article className="card stack" key={split.id}>
              <div className="spread">
                <div>
                  <h2>{split.name}</h2>
                  <div className="meta">
                    {split.days.map((day) => day.name).join(" · ")}
                    {split.isActive ? " · Active" : ""}
                  </div>
                </div>
              </div>
              <div className="actions">
                {split.isActive ? null : (
                  <button type="button" className="ghost" onClick={() => activate(split.id)}>
                    Use this split
                  </button>
                )}
                <button type="button" className="chip" onClick={() => setDraft(draftFromSplit(split))}>
                  Edit
                </button>
                <button type="button" className="danger" onClick={() => setPendingDelete(split)}>
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {pendingDelete ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <strong>Delete {pendingDelete.name}?</strong>
            <p className="muted">Logged workouts stay in History.</p>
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
