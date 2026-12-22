"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { todayLocalIso } from "@/lib/dates";
import { namesMatch } from "@/lib/library";
import type { LibraryPayload, ProgressSummary, Split, Workout, WorkoutInput } from "@/lib/types";
import {
  blankDraft,
  draftFromSplitDay,
  draftFromWorkout,
  setFromDraft,
  type DraftWorkout,
} from "./draft";
import { SplitsPanel } from "./SplitsPanel";
import { WorkoutForm } from "./WorkoutForm";

type Tab = "log" | "splits" | "history" | "progress";
type LogMode = "split" | "custom";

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
  kind: Workout["exercises"][number]["kind"],
  set: { reps: number | null; weightLbs: number | null; durationSeconds: number | null; distanceMiles: number | null },
): string {
  if (kind === "cardio") {
    const parts = [formatDuration(set.durationSeconds)];
    if (set.distanceMiles !== null) parts.push(`${set.distanceMiles} mi`);
    return parts.join(" · ");
  }
  return `${set.weightLbs ?? 0} lbs · ${set.reps ?? 0} reps`;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
}

export function WorkoutApp() {
  const [tab, setTab] = useState<Tab>("log");
  const [logMode, setLogMode] = useState<LogMode>("split");
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);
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

  function openSplitDay(split: Split, dayId: string) {
    setLogMode("split");
    setExpandedDayId(dayId);
    setDraft(draftFromSplitDay(split, dayId, recent, useLastWeights));
    setTab("log");
    setMessage(null);
    setError(null);
  }

  function toggleSplitDay(dayId: string) {
    if (!activeSplit) return;
    if (expandedDayId === dayId) {
      setExpandedDayId(null);
      return;
    }
    openSplitDay(activeSplit, dayId);
  }

  function switchLogMode(mode: LogMode) {
    setLogMode(mode);
    setExpandedDayId(null);
    if (!draft.id) setDraft(blankDraft());
    setMessage(null);
    setError(null);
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
      setExpandedDayId(null);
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

  const showCustomLog = Boolean(draft.id) || logMode === "custom" || !activeSplit;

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

        {loading ? <div className="card empty">Loading…</div> : null}

        {!loading && tab === "log" ? (
          <section className="stack">
            {!draft.id ? (
              <div className="segmented" role="tablist" aria-label="Log mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={logMode === "split"}
                  className="segment"
                  onClick={() => switchLogMode("split")}
                >
                  My Split
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={logMode === "custom"}
                  className="segment"
                  onClick={() => switchLogMode("custom")}
                >
                  Custom Log
                </button>
              </div>
            ) : null}

            {!showCustomLog && activeSplit ? (
              <div className="stack">
                <div className="card split-hero">
                  <div className="spread">
                    <div>
                      <p className="eyebrow">Active split</p>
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
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setUseLastWeights(checked);
                        if (expandedDayId) {
                          setDraft(draftFromSplitDay(activeSplit, expandedDayId, recent, checked));
                        }
                      }}
                    />
                    Use last weights and reps
                  </label>
                </div>

                <div className="day-grid">
                  {activeSplit.days.map((day) => {
                    const open = expandedDayId === day.id;
                    return (
                      <div className={`day-accordion${open ? " open" : ""}`} key={day.id}>
                        <button
                          type="button"
                          className="day-start"
                          aria-expanded={open}
                          onClick={() => toggleSplitDay(day.id)}
                        >
                          <strong>{day.name}</strong>
                          <span>
                            {day.exercises.length} exercise{day.exercises.length === 1 ? "" : "s"}
                          </span>
                        </button>
                        {open ? (
                          <div className="day-panel">
                            <WorkoutForm
                              draft={draft}
                              setDraft={setDraft}
                              library={library}
                              recent={recent}
                              titleChoices={titleChoices}
                              lastWorkout={null}
                              saving={saving}
                              heading="Log session"
                              showTitleChoices={false}
                              onSave={saveWorkout}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {!draft.id && logMode === "split" && !activeSplit ? (
              <div className="card empty stack">
                <p>No active split yet.</p>
                <button type="button" className="ghost" onClick={() => setTab("splits")}>
                  Set up a split
                </button>
              </div>
            ) : null}

            {showCustomLog && (draft.id || logMode === "custom" || !activeSplit) ? (
              draft.id || logMode === "custom" ? (
                <WorkoutForm
                  draft={draft}
                  setDraft={setDraft}
                  library={library}
                  recent={recent}
                  titleChoices={titleChoices}
                  lastWorkout={lastWorkout}
                  saving={saving}
                  heading={draft.id ? "Edit workout" : "Custom log"}
                  onSave={saveWorkout}
                />
              ) : null
            ) : null}
          </section>
        ) : null}

        {!loading && tab === "splits" ? (
          <SplitsPanel
            splits={splits}
            library={library}
            onChanged={refresh}
            onStartDay={(split, dayId) => openSplitDay(split, dayId)}
            onError={setError}
            onMessage={setMessage}
          />
        ) : null}

        {!loading && tab === "history" ? (
          <section className="stack">
            {workouts.length === 0 ? (
              <div className="card empty">No workouts yet.</div>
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
                          setLogMode("custom");
                          setExpandedDayId(null);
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
                          setLogMode("custom");
                          setExpandedDayId(null);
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
