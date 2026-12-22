"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { todayLocalIso } from "@/lib/dates";
import {
  EXERCISE_GROUPS,
  findLibraryExercise,
  namesMatch,
  normalizeName,
} from "@/lib/library";
import type {
  ExerciseKind,
  LibraryPayload,
  ProgressSummary,
  RecentExercise,
  SetInput,
  Split,
  Workout,
  WorkoutInput,
} from "@/lib/types";
import { SplitsPanel } from "./SplitsPanel";

type Tab = "log" | "splits" | "history" | "progress";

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
  libraryOpen: boolean;
  libraryQuery: string;
};

type DraftWorkout = {
  id?: string;
  title: string;
  workoutDate: string;
  notes: string;
  exercises: DraftExercise[];
};

function uid(): string {
  return crypto.randomUUID();
}

function emptySet(from?: Partial<DraftSet>): DraftSet {
  return {
    key: uid(),
    reps: from?.reps ?? "",
    weightLbs: from?.weightLbs ?? "",
    durationMin: from?.durationMin ?? "",
    distanceMiles: from?.distanceMiles ?? "",
  };
}

function emptyExercise(kind: ExerciseKind = "strength"): DraftExercise {
  return {
    key: uid(),
    name: "",
    kind,
    sets: [emptySet()],
    libraryOpen: false,
    libraryQuery: "",
  };
}

function blankDraft(): DraftWorkout {
  return {
    title: "",
    workoutDate: todayLocalIso(),
    notes: "",
    exercises: [emptyExercise()],
  };
}

function numOrNull(value: string, integer = false): number | null {
  if (value.trim() === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return integer ? Math.round(num) : num;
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

function draftFromSplitDay(split: Split, dayId: string, recent: RecentExercise[], useLast: boolean): DraftWorkout {
  const day = split.days.find((item) => item.id === dayId) ?? split.days[0];
  return {
    title: day?.name ?? split.name,
    workoutDate: todayLocalIso(),
    notes: "",
    exercises: (day?.exercises ?? []).map((exercise) => {
      const previous = useLast ? lastSetFromRecent(recent, exercise.name) : undefined;
      return {
        key: uid(),
        name: exercise.name,
        kind: exercise.kind,
        libraryOpen: false,
        libraryQuery: "",
        sets: exercise.sets.map((set) =>
          emptySet({
            reps:
              previous?.lastSet.reps !== null && previous?.lastSet.reps !== undefined
                ? String(previous.lastSet.reps)
                : set.reps === null
                  ? ""
                  : String(set.reps),
            weightLbs:
              previous?.lastSet.weightLbs !== null && previous?.lastSet.weightLbs !== undefined
                ? String(previous.lastSet.weightLbs)
                : set.weightLbs === null
                  ? ""
                  : String(set.weightLbs),
            durationMin:
              previous?.lastSet.durationSeconds !== null && previous?.lastSet.durationSeconds !== undefined
                ? String(Math.round((previous.lastSet.durationSeconds / 60) * 10) / 10)
                : set.durationSeconds === null
                  ? ""
                  : String(Math.round((set.durationSeconds / 60) * 10) / 10),
            distanceMiles:
              previous?.lastSet.distanceMiles !== null && previous?.lastSet.distanceMiles !== undefined
                ? String(previous.lastSet.distanceMiles)
                : set.distanceMiles === null
                  ? ""
                  : String(set.distanceMiles),
          }),
        ),
      };
    }),
  };
}

function draftFromWorkout(workout: Workout, asNew = false): DraftWorkout {
  return {
    id: asNew ? undefined : workout.id,
    title: workout.title,
    workoutDate: asNew ? todayLocalIso() : workout.workoutDate,
    notes: workout.notes,
    exercises: workout.exercises.map((exercise) => ({
      key: uid(),
      name: exercise.name,
      kind: exercise.kind,
      libraryOpen: false,
      libraryQuery: "",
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
  };
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs === 0 ? `${mins} min` : `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatHistorySet(
  kind: ExerciseKind,
  set: { reps: number | null; weightLbs: number | null; durationSeconds: number | null; distanceMiles: number | null },
): string {
  if (kind === "cardio") {
    const parts = [formatDuration(set.durationSeconds)];
    if (set.distanceMiles !== null) parts.push(`${set.distanceMiles} mi`);
    return parts.join(" & ");
  }
  return `${set.weightLbs ?? 0} lbs & ${set.reps ?? 0} reps`;
}

function bump(value: string, delta: number, min = 0): string {
  const current = value.trim() === "" ? 0 : Number(value);
  const next = Math.max(min, (Number.isFinite(current) ? current : 0) + delta);
  return String(Math.round(next * 10) / 10);
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
}

function lastSetFromRecent(recent: RecentExercise[], name: string): RecentExercise | undefined {
  return recent.find((exercise) => namesMatch(exercise.name, name));
}

export function WorkoutApp() {
  const [tab, setTab] = useState<Tab>("log");
  const [viewer, setViewer] = useState("You");
  const [draft, setDraft] = useState<DraftWorkout>(blankDraft);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [library, setLibrary] = useState<LibraryPayload | null>(null);
  const [splits, setSplits] = useState<Split[]>([]);
  const [useLastWeights, setUseLastWeights] = useState(true);
  const [progress, setProgress] = useState<ProgressSummary | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lastWorkout = workouts[0] ?? null;
  const recent = library?.recent ?? [];
  const activeSplit = splits.find((split) => split.isActive) ?? null;

  const refresh = useCallback(async () => {
    const today = todayLocalIso();
    const [meRes, workoutsRes, libraryRes, progressRes, splitsRes] = await Promise.all([
      fetch("/api/me"),
      fetch("/api/workouts"),
      fetch("/api/library"),
      fetch(`/api/progress?today=${today}`),
      fetch("/api/splits"),
    ]);
    if (!meRes.ok || !workoutsRes.ok || !libraryRes.ok || !progressRes.ok || !splitsRes.ok) {
      throw new Error("Could not load your workouts.");
    }
    const me = (await meRes.json()) as { name: string };
    const workoutBody = (await workoutsRes.json()) as { workouts: Workout[] };
    const libraryBody = (await libraryRes.json()) as LibraryPayload;
    const progressBody = (await progressRes.json()) as { progress: ProgressSummary };
    const splitsBody = (await splitsRes.json()) as { splits: Split[] };
    setViewer(me.name);
    setWorkouts(workoutBody.workouts);
    setLibrary(libraryBody);
    setProgress(progressBody.progress);
    setSplits(splitsBody.splits);
  }, []);

  useEffect(() => {
    refresh()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load."))
      .finally(() => setLoading(false));
  }, [refresh]);

  const payload = useMemo<WorkoutInput>(
    () => ({
      title: draft.title,
      workoutDate: draft.workoutDate,
      notes: draft.notes,
      exercises: draft.exercises.map((exercise) => ({
        name: exercise.name,
        kind: exercise.kind,
        sets: exercise.sets.map((set) => setFromDraft(set, exercise.kind)),
      })),
    }),
    [draft],
  );

  const titleChoices = useMemo(() => {
    const saved = (library?.savedTitles ?? []).slice(0, 6);
    const builtIn = library?.workoutTitles ?? [];
    return [...saved, ...builtIn.filter((title) => !saved.some((item) => namesMatch(item, title)))];
  }, [library]);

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

  function addExercise() {
    setDraft((current) => ({
      ...current,
      exercises: [...current.exercises, emptyExercise()],
    }));
  }

  async function saveWorkout() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(draft.id ? `/api/workouts/${draft.id}` : "/api/workouts", {
        method: draft.id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await readError(response));
      await refresh();
      setDraft(blankDraft());
      setMessage(draft.id ? "Workout updated." : "Workout saved.");
      setTab("history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setError(null);
    const response = await fetch(`/api/workouts/${pendingDelete.id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      setError(await readError(response));
      return;
    }
    setPendingDelete(null);
    if (draft.id === pendingDelete.id) setDraft(blankDraft());
    await refresh();
    setMessage("Workout deleted.");
  }

  return (
    <div className="app">
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <Image
              className="brand-mark"
              src="/icon-192.png"
              alt=""
              width={40}
              height={40}
              priority
            />
            <div className="brand-copy">
              <h1>Trainz</h1>
              <p>{viewer}</p>
            </div>
          </div>
        </header>

        <nav className="nav" aria-label="Main">
          {(
            [
              ["log", draft.id ? "Edit" : "Log"],
              ["splits", "Splits"],
              ["history", "History"],
              ["progress", "Progress"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className="nav-btn"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                setTab(id);
                setMessage(null);
                setError(null);
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        {error ? <div className="banner error">{error}</div> : null}
        {message ? <div className="banner ok">{message}</div> : null}

        {loading ? <div className="card empty">Loading workouts…</div> : null}

        {!loading && tab === "log" ? (
          <section className="stack">
            {activeSplit && !draft.id ? (
              <div className="card stack">
                <div className="spread">
                  <div>
                    <strong>Active split</strong>
                    <h2>{activeSplit.name}</h2>
                  </div>
                  <button type="button" className="chip" onClick={() => setTab("splits")}>
                    Change
                  </button>
                </div>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={useLastWeights}
                    onChange={(event) => setUseLastWeights(event.target.checked)}
                  />
                  Use last weights and reps when available
                </label>
                <div className="day-grid">
                  {activeSplit.days.map((day) => (
                    <button
                      key={day.id}
                      type="button"
                      className="day-start"
                      onClick={() => {
                        setDraft(draftFromSplitDay(activeSplit, day.id, recent, useLastWeights));
                        setMessage(null);
                        setError(null);
                      }}
                    >
                      <strong>Start {day.name}</strong>
                      <span>
                        {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="card stack">
              <div className="spread">
                <strong>{draft.id ? "Edit workout" : "Log a workout"}</strong>
                {lastWorkout && !draft.id ? (
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => setDraft(draftFromWorkout(lastWorkout, true))}
                  >
                    Repeat last
                  </button>
                ) : null}
              </div>
              <label className="field">
                Workout name
                <input
                  type="text"
                  value={draft.title}
                  maxLength={80}
                  placeholder="Type any workout name"
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </label>
              <p className="hint">Type your own name, or tap a common workout below.</p>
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

            {draft.exercises.map((exercise, exerciseIndex) => {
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

              return (
                <article className="exercise" key={exercise.key}>
                  <div className="spread">
                    <label className="field exercise-name-field">
                      Exercise name
                      <input
                        className="exercise-name-input"
                        type="text"
                        value={exercise.name}
                        maxLength={80}
                        placeholder="Type any exercise name"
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
                  <p className="hint">
                    {isCustom
                      ? "Custom exercise — it will be saved for next time."
                      : "Type a custom name, or browse the library."}
                  </p>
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
                          Copy set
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
                          <div className="set-amp" aria-hidden="true">
                            &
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
                          <div className="set-amp" aria-hidden="true">
                            &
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
                        onClick={() =>
                          updateExercise(exercise.key, { sets: exercise.sets.slice(0, -1) })
                        }
                      >
                        Remove last set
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
                    {exercise.libraryOpen ? "Hide library" : "Browse exercise library"}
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

            <button type="button" className="ghost" onClick={addExercise}>
              Add exercise
            </button>

            <div className="savebar">
              <button type="button" className="primary" disabled={saving} onClick={saveWorkout}>
                {saving ? "Saving…" : draft.id ? "Save changes" : "Save workout"}
              </button>
            </div>
          </section>
        ) : null}

        {!loading && tab === "splits" ? (
          <SplitsPanel
            splits={splits}
            library={library}
            onChanged={refresh}
            onStartDay={(split, dayId) => {
              setDraft(draftFromSplitDay(split, dayId, recent, useLastWeights));
              setTab("log");
              setMessage(null);
              setError(null);
            }}
            onError={setError}
            onMessage={setMessage}
          />
        ) : null}

        {!loading && tab === "history" ? (
          <section className="stack">
            {workouts.length === 0 ? (
              <div className="card empty">No workouts yet. Log your first session.</div>
            ) : (
              workouts.map((workout) => (
                  <article className="card history-card" key={workout.id}>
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
                                Set {setIndex + 1}. {formatHistorySet(exercise.kind, set)}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ))}
                      {workout.notes ? <p>{workout.notes}</p> : null}
                      <div className="actions">
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => {
                            setDraft(draftFromWorkout(workout));
                            setTab("log");
                            setMessage(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="chip"
                          onClick={() => {
                            setDraft(draftFromWorkout(workout, true));
                            setTab("log");
                            setMessage(null);
                          }}
                        >
                          Log again
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => setPendingDelete(workout)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
              ))
            )}
          </section>
        ) : null}

        {!loading && tab === "progress" ? (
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
            {!progress || progress.exercises.length === 0 ? (
              <div className="card empty">Personal bests appear after you log a workout.</div>
            ) : (
              progress.exercises.map((exercise) => {
                const max = Math.max(...exercise.history.map((point) => point.value), 1);
                return (
                  <article className="card progress-card" key={exercise.name}>
                    <div className="spread">
                      <h2>{exercise.name}</h2>
                      <span className="meta">
                        {exercise.sessions} session{exercise.sessions === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="meta">
                      {exercise.kind === "cardio"
                        ? [
                            exercise.bestDistanceMiles !== null
                              ? `Best ${exercise.bestDistanceMiles} mi`
                              : null,
                            exercise.bestDurationSeconds !== null
                              ? `Longest ${formatDuration(exercise.bestDurationSeconds)}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "No cardio best yet"
                        : exercise.bestWeightLbs
                          ? `Best ${exercise.bestWeightLbs} lbs${
                              exercise.bestReps !== null ? ` × ${exercise.bestReps}` : ""
                            }`
                          : exercise.bestReps
                            ? `Best ${exercise.bestReps} reps`
                            : "No best yet"}
                    </p>
                    {exercise.history.length > 1 ? (
                      <div className="bars" aria-hidden="true">
                        {exercise.history.map((point) => (
                          <div
                            key={`${point.date}-${point.value}`}
                            className="bar"
                            title={`${point.date}: ${point.value}`}
                            style={{ height: `${Math.max(12, (point.value / max) * 100)}%` }}
                          />
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        ) : null}
      </div>

      {pendingDelete ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <strong>Delete {pendingDelete.title}?</strong>
            <p className="muted">This removes the workout from your history.</p>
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
    </div>
  );
}
