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
  hydrateSplitDay,
  latestDayWorkout,
  mergeDayWorkouts,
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
  const autosaveChain = useRef(Promise.resolve());
  const baselineRef = useRef<string>("");
  const restoredRef = useRef(false);
  const serverRecoveredRef = useRef(false);

  draftRef.current = draft;
  expandedDayIdRef.current = expandedDayId;
  expandedExerciseKeyRef.current = expandedExerciseKey;
  logModeRef.current = logMode;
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

  function workoutPayload(value: DraftWorkout, completedOnly = false): WorkoutInput {
    return {
      title: value.title,
      workoutDate: value.workoutDate,
      notes: value.notes,
      exercises: value.exercises
        .filter((exercise) => exercise.name.trim() !== "")
        .map((exercise) => ({
          name: exercise.name,
          kind: exercise.kind,
          sets: exercise.sets
            .filter((set) => !completedOnly || set.completed)
            .map((set) => setFromDraft(set, exercise.kind)),
        }))
        .filter((exercise) => exercise.sets.length > 0),
    };
  }

  function todaysDayWorkouts(dayName: string, date: string, source = workouts): Workout[] {
    return source.filter(
      (workout) => workout.workoutDate === date && namesMatch(workout.title, dayName),
    );
  }

  async function lookupTodaysWorkoutId(title: string, date: string): Promise<string | null> {
    try {
      const response = await fetch("/api/workouts");
      if (!response.ok) return latestDayWorkout(todaysDayWorkouts(title, date))?.id ?? null;
      const data = (await response.json()) as { workouts?: Workout[] };
      return latestDayWorkout(todaysDayWorkouts(title, date, data.workouts ?? []))?.id ?? null;
    } catch {
      return latestDayWorkout(todaysDayWorkouts(title, date))?.id ?? null;
    }
  }

  function rememberSavedWorkoutId(id: string | null) {
    savedWorkoutIdRef.current = id;
    setSavedWorkoutId(id);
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
    const run = async () => {
      const current = draftRef.current;
      if (logModeRef.current !== "split" || !expandedDayIdRef.current) return;
      if (!sessionStarted(current)) return;
      const body = workoutPayload(current, true);
      if (!body.title || body.exercises.length === 0) return;
      if (!options?.keepalive) setSaveStatus("saving");
      try {
        let existingId = savedWorkoutIdRef.current ?? current.id ?? null;
        if (!existingId) existingId = await lookupTodaysWorkoutId(body.title, body.workoutDate);
        if (existingId) rememberSavedWorkoutId(existingId);
        const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
          method: existingId ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(existingId ? body : { ...body, upsertSameDay: true }),
          keepalive: Boolean(options?.keepalive),
        });
        if (existingId && response.status === 404) {
          rememberSavedWorkoutId(null);
          const created = await fetch("/api/workouts", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, upsertSameDay: true }),
            keepalive: Boolean(options?.keepalive),
          });
          if (!created.ok) throw new Error(await readError(created));
          const createdData = (await created.json()) as { workout?: { id: string } };
          if (createdData.workout?.id) rememberSavedWorkoutId(createdData.workout.id);
        } else {
          if (!response.ok) throw new Error(await readError(response));
          const data = (await response.json()) as { workout?: { id: string } };
          const savedId = data.workout?.id ?? existingId;
          if (savedId) rememberSavedWorkoutId(savedId);
        }
        persistDraft(draftRef.current);
        if (!options?.keepalive) {
          setSaveStatus("saved");
          await refresh();
        }
      } catch {
        if (!options?.keepalive) setSaveStatus(null);
      }
    };

    const next = autosaveChain.current.then(run, run);
    autosaveChain.current = next.then(
      () => undefined,
      () => undefined,
    );
    await next;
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
    const day = splits
      .flatMap((split) => split.days.map((item) => ({ split, day: item })))
      .find((item) => item.day.id === stored.expandedDayId);
    const dayName = day?.day.name ?? restored.title;
    const daySessions = todaysDayWorkouts(dayName, restored.workoutDate);
    const server = mergeDayWorkouts(daySessions);
    const latest = latestDayWorkout(daySessions);
    const merged = day
      ? hydrateSplitDay({
          split: day.split,
          dayId: day.day.id,
          recent,
          useLast: useLastWeights,
          local: restored,
          server,
        })
      : restored;
    const savedId = latest?.id ?? stored.savedWorkoutId ?? server?.id ?? null;
    setLogMode(stored.logMode);
    setExpandedDayId(stored.expandedDayId);
    setExpandedExerciseKey(stored.expandedExerciseKey ?? null);
    setDraft(merged);
    rememberSavedWorkoutId(savedId);
    setSaveStatus(savedId ? "saved" : null);
    baselineRef.current = "restored";
    // Restore once after the first successful load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, workouts, splits]);

  useEffect(() => {
    if (loading || !restoredRef.current || serverRecoveredRef.current) return;
    serverRecoveredRef.current = true;
    if (readStoredDraft() || expandedDayId || !activeSplit) return;
    const today = todayLocalIso();
    const todaySessions = workouts.filter(
      (workout) =>
        workout.workoutDate === today &&
        activeSplit.days.some((day) => namesMatch(day.name, workout.title)),
    );
    const latest = latestDayWorkout(todaySessions);
    if (!latest) return;
    const day = activeSplit.days.find((item) => namesMatch(item.name, latest.title));
    if (!day) return;
    const daySessions = todaysDayWorkouts(day.name, today);
    const server = mergeDayWorkouts(daySessions);
    const hydrated = hydrateSplitDay({
      split: activeSplit,
      dayId: day.id,
      recent,
      useLast: useLastWeights,
      local: null,
      server,
    });
    setLogMode("split");
    setExpandedDayId(day.id);
    setDraft(hydrated);
    rememberSavedWorkoutId(latestDayWorkout(daySessions)?.id ?? latest.id);
    setSaveStatus("saved");
    baselineRef.current = "restored";
    // Only recover a server workout when there is no local draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, workouts, splits, activeSplit]);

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
    const day = split.days.find((item) => item.id === dayId);
    const local =
      stored?.logMode === "split" && stored.expandedDayId === dayId && stored.draft.title
        ? stored.draft
        : null;
    const daySessions = day ? todaysDayWorkouts(day.name, todayLocalIso()) : [];
    const server = mergeDayWorkouts(daySessions);
    const latest = latestDayWorkout(daySessions);
    const nextDraft = hydrateSplitDay({
      split,
      dayId,
      recent,
      useLast: useLastWeights,
      local,
      server,
    });
    const savedId = latest?.id ?? (local ? stored?.savedWorkoutId : null) ?? server?.id ?? null;
    setLogMode("split");
    setExpandedDayId(dayId);
    setExpandedExerciseKey(local ? stored?.expandedExerciseKey ?? null : null);
    setDraft(nextDraft);
    rememberSavedWorkoutId(savedId);
    baselineRef.current = local || server ? "restored" : draftFingerprint(nextDraft);
    setSaveStatus(savedId ? "saved" : null);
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
    rememberSavedWorkoutId(null);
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
      await autosaveChain.current;
      const current = draftRef.current;
      let existingId = savedWorkoutIdRef.current ?? current.id ?? null;
      const splitSave = logModeRef.current === "split" && !current.id;
      if (!existingId && splitSave) {
        existingId = await lookupTodaysWorkoutId(current.title, current.workoutDate);
      }
      const payload = workoutPayload(
        current,
        current.exercises.some((exercise) => exercise.sets.some((set) => set.completed)),
      );
      const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
        method: existingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(existingId || !splitSave ? payload : { ...payload, upsertSameDay: true }),
      });
      if (!response.ok) throw new Error(await readError(response));
      await refresh();
      clearStoredDraft();
      setDraft(blankDraft());
      rememberSavedWorkoutId(null);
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
                          setDraft((current) => {
                            const refreshed = draftFromSplitDay(activeSplit, expandedDayId, recent, checked);
                            return {
                              ...current,
                              exercises: current.exercises.map((exercise, exerciseIndex) => ({
                                ...exercise,
                                sets: exercise.sets.map((set, setIndex) => {
                                  if (set.completed) return set;
                                  const next = refreshed.exercises[exerciseIndex]?.sets[setIndex];
                                  return next ? { ...set, ...next, key: set.key, completed: false } : set;
                                }),
                              })),
                            };
                          });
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
