"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { clearStoredDraft, readStoredDraft, writeStoredDraft } from "./draft-store";
import { ProgressPanel } from "./ProgressPanel";
import { COMPACT_SPLIT_SETS } from "./set-logging";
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
  const [expandedExerciseKey, setExpandedExerciseKey] = useState<string | null>(null);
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
  const [saveStatus, setSaveStatus] = useState<"saving" | "saved" | null>(null);
  const [savedWorkoutId, setSavedWorkoutId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const expandedDayIdRef = useRef(expandedDayId);
  const expandedExerciseKeyRef = useRef(expandedExerciseKey);
  const logModeRef = useRef(logMode);
  const autosaveTimer = useRef<number | null>(null);
  const savedWorkoutIdRef = useRef(savedWorkoutId);
  const autosaveInFlight = useRef(false);
  const autosaveQueued = useRef(false);
  const baselineRef = useRef<string>("");
  const restoredRef = useRef(false);

  draftRef.current = draft;
  expandedDayIdRef.current = expandedDayId;
  expandedExerciseKeyRef.current = expandedExerciseKey;
  logModeRef.current = logMode;
  savedWorkoutIdRef.current = savedWorkoutId;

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

  const titleChoices = useMemo(() => {
    const saved = (library?.savedTitles ?? []).slice(0, 6);
    const builtIn = library?.workoutTitles ?? [];
    return [...saved, ...builtIn.filter((title) => !saved.some((item) => namesMatch(item, title)))];
  }, [library]);

  function draftFingerprint(value: DraftWorkout): string {
    return JSON.stringify({
      title: value.title,
      workoutDate: value.workoutDate,
      notes: value.notes,
      exercises: value.exercises.map((exercise) => ({
        name: exercise.name,
        kind: exercise.kind,
        sets: exercise.sets.map((set) => ({
          reps: set.reps,
          weightLbs: set.weightLbs,
          durationMin: set.durationMin,
          distanceMiles: set.distanceMiles,
          completed: Boolean(set.completed),
        })),
      })),
    });
  }

  function workoutPayload(value: DraftWorkout): WorkoutInput {
    return {
      title: value.title,
      workoutDate: value.workoutDate,
      notes: value.notes,
      exercises: value.exercises
        .filter((exercise) => exercise.name.trim() !== "")
        .map((exercise) => ({
          name: exercise.name,
          kind: exercise.kind,
          sets: exercise.sets.map((set) => setFromDraft(set, exercise.kind)),
        })),
    };
  }

  function persistDraft(nextDraft = draftRef.current) {
    if (!nextDraft.title && !expandedDayIdRef.current && logModeRef.current !== "custom") return;
    const stored = readStoredDraft();
    writeStoredDraft({
      logMode: logModeRef.current,
      expandedDayId: expandedDayIdRef.current ?? stored?.expandedDayId ?? null,
      expandedExerciseKey: expandedExerciseKeyRef.current,
      savedWorkoutId: savedWorkoutIdRef.current ?? nextDraft.id ?? null,
      draft: nextDraft,
    });
  }

  function sessionStarted(value: DraftWorkout): boolean {
    if (value.notes.trim() !== "") return true;
    if (value.exercises.some((exercise) => exercise.sets.some((set) => set.completed))) return true;
    if (baselineRef.current === "restored") return true;
    return baselineRef.current !== "" && draftFingerprint(value) !== baselineRef.current;
  }

  async function autosaveWorkout(options?: { keepalive?: boolean; flush?: boolean }) {
    const current = draftRef.current;
    if (logModeRef.current !== "split" || !expandedDayIdRef.current) return;
    if (!sessionStarted(current)) return;
    const body = workoutPayload(current);
    if (!body.title || body.exercises.length === 0) return;
    if (autosaveInFlight.current) {
      autosaveQueued.current = true;
      return;
    }
    autosaveInFlight.current = true;
    if (!options?.keepalive) setSaveStatus("saving");
    try {
      const existingId = savedWorkoutIdRef.current ?? current.id ?? null;
      const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
        method: existingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        keepalive: Boolean(options?.keepalive),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { workout?: { id: string } };
      const savedId = data.workout?.id ?? existingId;
      if (savedId) {
        savedWorkoutIdRef.current = savedId;
        setSavedWorkoutId(savedId);
      }
      persistDraft(draftRef.current);
      if (!options?.keepalive) {
        setSaveStatus("saved");
        await refresh();
      }
    } catch {
      if (!options?.keepalive) setSaveStatus(null);
    } finally {
      autosaveInFlight.current = false;
      if (autosaveQueued.current) {
        autosaveQueued.current = false;
        void autosaveWorkout(options);
      }
    }
  }

  function scheduleAutosave() {
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(() => {
      void autosaveWorkout();
    }, 700);
  }

  useEffect(() => {
    if (loading || restoredRef.current) return;
    restoredRef.current = true;
    const stored = readStoredDraft();
    if (!stored) return;
    const restored = { ...stored.draft };
    delete restored.id;
    let savedId = stored.savedWorkoutId;
    if (!savedId) {
      const match = workouts.find(
        (workout) => workout.title === restored.title && workout.workoutDate === restored.workoutDate,
      );
      if (match) savedId = match.id;
    }
    setLogMode(stored.logMode);
    setExpandedDayId(stored.expandedDayId);
    setExpandedExerciseKey(stored.expandedExerciseKey ?? null);
    setDraft(restored);
    setSavedWorkoutId(savedId);
    setSaveStatus(savedId ? "saved" : null);
    baselineRef.current = "restored";
  }, [loading, workouts]);

  useEffect(() => {
    if (loading) return;
    persistDraft();
    if (logMode === "split" && expandedDayId && sessionStarted(draft)) scheduleAutosave();
    // Draft helpers close over refs and the latest render state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, expandedDayId, expandedExerciseKey, logMode, loading]);

  useEffect(() => {
    function flush() {
      persistDraft();
      void autosaveWorkout({ keepalive: true, flush: true });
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
    // Flush handlers read the latest draft from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openSplitDay(split: Split, dayId: string) {
    const stored = readStoredDraft();
    const restore =
      stored?.logMode === "split" && stored.expandedDayId === dayId && stored.draft.title
        ? stored.draft
        : null;
    const nextDraft = restore ?? draftFromSplitDay(split, dayId, recent, useLastWeights);
    setLogMode("split");
    setExpandedDayId(dayId);
    setExpandedExerciseKey(restore ? stored?.expandedExerciseKey ?? null : null);
    setDraft(nextDraft);
    setSavedWorkoutId(restore ? stored?.savedWorkoutId ?? null : null);
    baselineRef.current = restore ? "restored" : draftFingerprint(nextDraft);
    setSaveStatus(restore && stored?.savedWorkoutId ? "saved" : null);
    setTab("log");
    setMessage(null);
    setError(null);
  }

  function toggleSplitDay(dayId: string) {
    if (!activeSplit) return;
    if (expandedDayId === dayId) {
      setExpandedDayId(null);
      persistDraft();
      return;
    }
    openSplitDay(activeSplit, dayId);
  }

  function switchLogMode(mode: LogMode) {
    setLogMode(mode);
    setExpandedDayId(null);
    if (!draft.id) setDraft(blankDraft());
    setSavedWorkoutId(null);
    setSaveStatus(null);
    setMessage(null);
    setError(null);
  }

  async function saveWorkout() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
      const current = draftRef.current;
      const existingId = savedWorkoutIdRef.current ?? current.id;
      const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
        method: existingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(workoutPayload(current)),
      });
      if (!response.ok) throw new Error(await readError(response));
      await refresh();
      clearStoredDraft();
      setDraft(blankDraft());
      setSavedWorkoutId(null);
      setExpandedDayId(null);
      setExpandedExerciseKey(null);
      setSaveStatus(null);
      baselineRef.current = "";
      setMessage(existingId ? "Workout updated." : "Workout saved.");
      if (logModeRef.current !== "split") setTab("history");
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
                          className="day-start prominent"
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
                              compactSets={COMPACT_SPLIT_SETS}
                              saveStatus={saveStatus}
                              finishLabel="Finish & save"
                              openExerciseKey={expandedExerciseKey}
                              onOpenExercise={setExpandedExerciseKey}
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

        {!loading && tab === "progress" ? <ProgressPanel progress={progress} /> : null}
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
