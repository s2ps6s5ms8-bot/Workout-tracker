"use client";

import Image from "next/image";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { addDays, dateForWeekday, mondayOfWeek, msUntilNextLocalMidnight, todayLocalIso } from "@/lib/dates";
import { WEEKDAY_PILLS, isoWeekday, weekdayLabel } from "@/lib/weekdays";
import { namesMatch } from "@/lib/library";
import type { LibraryPayload, ProgressSummary, Split, Workout, WorkoutInput } from "@/lib/types";
import {
  blankDraft,
  draftFromWorkout,
  hydrateSplitDay,
  latestDayWorkout,
  mergeDayWorkouts,
  setFromDraft,
  type DraftWorkout,
} from "./draft";
import {
  clearStoredDraft,
  readCurrentStoredDraft,
  readStoredDraft,
  storedDraftDayId,
  writeStoredDraft,
} from "./draft-store";
import { LaunchSplash } from "./LaunchSplash";
import { ProgressPanel as ProgressPanelView } from "./ProgressPanel";
import { RestTimer } from "./RestTimer";
import { COMPACT_SPLIT_SETS } from "./set-logging";
import { SplitsPanel as SplitsPanelView } from "./SplitsPanel";
import { TabBar, type AppTab } from "./TabBar";

const SplitsPanel = memo(SplitsPanelView);
const ProgressPanel = memo(ProgressPanelView);
import { WorkoutForm } from "./WorkoutForm";

type Tab = AppTab;
type LogMode = "split" | "custom";

function WeekStrip({
  split,
  workouts,
  peekWeekday,
  onPeek,
}: {
  split: Split;
  workouts: Workout[];
  peekWeekday: number | null;
  onPeek: (weekday: number | null) => void;
}) {
  const today = todayLocalIso();
  const todayWeekday = isoWeekday(today);
  const monday = mondayOfWeek(today);
  const logged = new Set(workouts.map((workout) => workout.workoutDate));
  const scheduled = new Set(split.days.flatMap((day) => day.weekdays ?? []));
  const shown = peekWeekday ?? todayWeekday;
  const shownDay = split.days.find((day) => (day.weekdays ?? []).includes(shown));
  const peekLabel = `${weekdayLabel(shown)} · ${shownDay ? shownDay.name : "Rest day"}`;

  return (
    <div className="week-strip-wrap">
      <div className="week-strip" aria-label="This week">
        {WEEKDAY_PILLS.map((pill, index) => {
          const date = addDays(monday, index);
          const isToday = pill.id === todayWeekday;
          const isPeek = peekWeekday === pill.id;
          const isScheduled = scheduled.has(pill.id);
          return (
            <button
              key={pill.id}
              type="button"
              className={`week-day${isToday ? " today" : ""}${isPeek ? " peek" : ""}${isScheduled ? " scheduled" : " rest"}`}
              aria-pressed={isPeek || (peekWeekday === null && isToday)}
              aria-label={`${pill.label}${isScheduled ? "" : ", rest day"}`}
              onClick={() => onPeek(pill.id === todayWeekday ? null : pill.id)}
            >
              <span>{pill.short}</span>
              {logged.has(date) ? <i className="week-dot" /> : <i className="week-dot empty" />}
            </button>
          );
        })}
      </div>
      <p className="week-peek">{shownDay ? peekLabel : `${weekdayLabel(shown)} · Rest day`}</p>
    </div>
  );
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
  const [logDate, setLogDate] = useState(todayLocalIso);
  const [historySession, setHistorySession] = useState(false);
  const [peekWeekday, setPeekWeekday] = useState<number | null>(null);
  const [showOtherWorkouts, setShowOtherWorkouts] = useState(false);
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);
  const [expandedExerciseKey, setExpandedExerciseKey] = useState<string | null>(null);
  const [viewer, setViewer] = useState("You");
  const [draft, setDraft] = useState<DraftWorkout>(blankDraft);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [library, setLibrary] = useState<LibraryPayload | null>(null);
  const [splits, setSplits] = useState<Split[]>([]);
  const [useLastWeights] = useState(true);
  const [progress, setProgress] = useState<ProgressSummary | null>(null);
  const [seenRecapWeek, setSeenRecapWeek] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saving" | "saved" | null>(null);
  const [savedWorkoutId, setSavedWorkoutId] = useState<string | null>(null);
  const [restNonce, setRestNonce] = useState(0);
  const [restResetNonce, setRestResetNonce] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const expandedDayIdRef = useRef(expandedDayId);
  const expandedExerciseKeyRef = useRef(expandedExerciseKey);
  const draftDayIdRef = useRef<string | null>(null);
  const logModeRef = useRef(logMode);
  const logDateRef = useRef(logDate);
  const historySessionRef = useRef(historySession);
  const autosaveTimer = useRef<number | null>(null);
  const savedWorkoutIdRef = useRef(savedWorkoutId);
  const autosaveChain = useRef(Promise.resolve());
  const baselineRef = useRef<string>("");
  const restoredRef = useRef(false);
  const serverRecoveredRef = useRef(false);
  const sessionDayRef = useRef(todayLocalIso());
  const rollingDayRef = useRef(false);

  draftRef.current = draft;
  expandedDayIdRef.current = expandedDayId;
  expandedExerciseKeyRef.current = expandedExerciseKey;
  logModeRef.current = logMode;
  logDateRef.current = logDate;
  historySessionRef.current = historySession;
  const lastWorkout = workouts[0] ?? null;
  const recent = library?.recent ?? [];
  const activeSplit = splits.find((split) => split.isActive) ?? null;

  const refresh = useCallback(async () => {
    const today = todayLocalIso();
    const [meRes, workoutsRes, libraryRes, progressRes, splitsRes] = await Promise.all([
      fetch("/api/me", { cache: "no-store" }),
      fetch("/api/workouts", { cache: "no-store" }),
      fetch("/api/library", { cache: "no-store" }),
      fetch(`/api/progress?today=${today}`, { cache: "no-store" }),
      fetch("/api/splits", { cache: "no-store" }),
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

  useEffect(() => {
    try {
      setSeenRecapWeek(window.localStorage.getItem("trainz.weeklyRecapSeen"));
    } catch {
      setSeenRecapWeek(null);
    }
  }, []);

  const recapWeek = progress?.weeklyRecap?.ready ? progress.weeklyRecap.weekStart : null;
  const recapNew = Boolean(recapWeek && seenRecapWeek !== recapWeek);
  const progressNotice = Boolean(recapNew && tab !== "progress");

  function markRecapViewed() {
    if (!recapWeek) return;
    setSeenRecapWeek(recapWeek);
    try {
      window.localStorage.setItem("trainz.weeklyRecapSeen", recapWeek);
    } catch {
      // The notice can stay in memory if storage is unavailable.
    }
  }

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
          muscleGroup: exercise.muscleGroup ?? null,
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
    if (historySessionRef.current || nextDraft.id) return;
    if (!nextDraft.title && !expandedDayIdRef.current && !draftDayIdRef.current) return;
    if (nextDraft.workoutDate && nextDraft.workoutDate !== logDateRef.current) {
      return;
    }
    const stored = readStoredDraft();
    const draftDayId =
      expandedDayIdRef.current ?? draftDayIdRef.current ?? storedDraftDayId(stored);
    draftDayIdRef.current = draftDayId;
    writeStoredDraft({
      logMode: "split",
      draftDayId,
      expandedDayId: draftDayId,
      expandedExerciseKey: expandedDayIdRef.current ? expandedExerciseKeyRef.current : null,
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

  async function autosaveWorkout(options?: { keepalive?: boolean; flush?: boolean; flushOld?: boolean }) {
    const run = async () => {
      const current = draftRef.current;
      const historyEdit = historySessionRef.current || Boolean(current.id);
      if (!historyEdit && (logModeRef.current !== "split" || !expandedDayIdRef.current)) return;
      if (!historyEdit && !sessionStarted(current)) return;
      if (!historyEdit && !options?.flushOld && current.workoutDate !== todayLocalIso()) return;
      const body = workoutPayload(current, historyEdit ? false : true);
      if (!body.title || body.exercises.length === 0) return;
      if (historyEdit && body.exercises.some((exercise) => !exercise.name.trim())) return;
      if (
        historyEdit &&
        baselineRef.current !== "" &&
        baselineRef.current !== "restored" &&
        draftFingerprint(current) === baselineRef.current
      ) {
        return;
      }
      if (!options?.keepalive) setSaveStatus("saving");
      try {
        let existingId = savedWorkoutIdRef.current ?? current.id ?? null;
        if (!existingId) existingId = await lookupTodaysWorkoutId(body.title, body.workoutDate);
        if (existingId) rememberSavedWorkoutId(existingId);
        const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
          method: existingId ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(existingId ? { ...body, liveSession: !historyEdit } : { ...body, upsertSameDay: true, liveSession: true }),
          keepalive: Boolean(options?.keepalive),
        });
        if (existingId && response.status === 404) {
          rememberSavedWorkoutId(null);
          const created = await fetch("/api/workouts", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, upsertSameDay: true, liveSession: true }),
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
        if (historyEdit) baselineRef.current = draftFingerprint(draftRef.current);
        if (!options?.keepalive) {
          setSaveStatus("saved");
          if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea")) {
            window.setTimeout(() => {
              if (!(document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea"))) {
                void refresh();
              }
            }, 400);
          } else {
            await refresh();
          }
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
    }, 250);
  }

  useLayoutEffect(() => {
    if (loading || restoredRef.current) return;
    restoredRef.current = true;
    const stored = readCurrentStoredDraft();
    if (!stored) return;
    if (isStaleSavedDraft(stored)) {
      discardStaleDraft();
      return;
    }
    const restored = { ...stored.draft };
    delete restored.id;
    const storedDayId = storedDraftDayId(stored);
    const day = splits
      .flatMap((split) => split.days.map((item) => ({ split, day: item })))
      .find((item) => item.day.id === storedDayId);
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
          workouts,
          sessionDate: restored.workoutDate,
        })
      : restored;
    const savedId = latest?.id ?? stored.savedWorkoutId ?? server?.id ?? null;
    draftDayIdRef.current = storedDayId;
    setLogMode("split");
    setHistorySession(false);
    setLogDate(todayLocalIso());
    setExpandedDayId(null);
    setExpandedExerciseKey(null);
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
    if (readCurrentStoredDraft() || expandedDayId || !activeSplit) return;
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
      workouts,
      sessionDate: today,
    });
    draftDayIdRef.current = day.id;
    setLogMode("split");
    setExpandedDayId(null);
    setExpandedExerciseKey(null);
    setDraft(hydrated);
    rememberSavedWorkoutId(latestDayWorkout(daySessions)?.id ?? latest.id);
    setSaveStatus("saved");
    baselineRef.current = "restored";
    // Only recover a server workout when there is no local draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, workouts, splits, activeSplit]);

  useEffect(() => {
    if (loading || !activeSplit || !expandedDayId || logMode !== "split" || historySession) return;
    const day = activeSplit.days.find((item) => item.id === expandedDayId);
    if (!day) return;
    const nextNames = draft.exercises.map((exercise) => exercise.name.trim()).filter(Boolean);
    const currentNames = day.exercises.map((exercise) => exercise.name.trim());
    if (nextNames.length === 0 || nextNames.join("|").toLowerCase() === currentNames.join("|").toLowerCase()) {
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/splits/${activeSplit.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dayId: day.id, exerciseNames: nextNames }),
        cache: "no-store",
      }).then(() => refresh());
    }, 300);
    return () => window.clearTimeout(timer);
    // Persist a Log reorder onto the split day so the order survives closing the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.exercises, expandedDayId, activeSplit, loading, logMode, historySession]);

  useEffect(() => {
    if (loading) return;
    persistDraft();
    if (logMode === "split" && expandedDayId && sessionStarted(draft)) scheduleAutosave();
    if ((historySession || draft.id) && draft.id) scheduleAutosave();
    // Draft helpers close over refs and the latest render state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, expandedDayId, expandedExerciseKey, logMode, loading]);

  useEffect(() => {
    function flush() {
      persistDraft();
      void autosaveWorkout({ keepalive: true, flush: true });
    }
    async function rollToCurrentDay() {
      const today = todayLocalIso();
      if (today === sessionDayRef.current || rollingDayRef.current) return;
      rollingDayRef.current = true;
      try {
        if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
        await autosaveWorkout({ flush: true, flushOld: true });
        clearStoredDraft();
        const fresh = blankDraft();
        fresh.workoutDate = today;
        draftRef.current = fresh;
        expandedDayIdRef.current = null;
        expandedExerciseKeyRef.current = null;
        draftDayIdRef.current = null;
        rememberSavedWorkoutId(null);
        sessionDayRef.current = today;
        logDateRef.current = today;
        setDraft(fresh);
        setLogDate(today);
        setPeekWeekday(null);
        setExpandedDayId(null);
        setExpandedExerciseKey(null);
        setSaveStatus(null);
        setRestResetNonce((value) => value + 1);
        baselineRef.current = "";
        await refresh();
      } finally {
        rollingDayRef.current = false;
      }
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        flush();
        return;
      }
      if (document.visibilityState === "visible") void rollToCurrentDay();
    }
    function onResume() {
      void rollToCurrentDay();
    }
    window.addEventListener("pagehide", flush);
    window.addEventListener("pageshow", onResume);
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void rollToCurrentDay();
    }, 30000);
    let midnightTimer = window.setTimeout(function scheduleMidnight() {
      void rollToCurrentDay();
      midnightTimer = window.setTimeout(scheduleMidnight, msUntilNextLocalMidnight());
    }, msUntilNextLocalMidnight());
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("pageshow", onResume);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
      window.clearTimeout(midnightTimer);
    };
    // Flush handlers read the latest draft from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openSplitDay(split: Split, dayId: string) {
    const stored = readCurrentStoredDraft();
    if (stored && isStaleSavedDraft(stored)) discardStaleDraft();
    const liveStored = stored && !isStaleSavedDraft(stored) ? stored : null;
    const day = split.days.find((item) => item.id === dayId);
    const local =
      liveStored &&
      storedDraftDayId(liveStored) === dayId &&
      liveStored.draft.title &&
      liveStored.draft.workoutDate === (logDateRef.current || todayLocalIso())
        ? liveStored.draft
        : null;
    const sessionDate = logDateRef.current || todayLocalIso();
    const daySessions = day ? todaysDayWorkouts(day.name, sessionDate) : [];
    const server = mergeDayWorkouts(daySessions);
    const latest = latestDayWorkout(daySessions);
    const nextDraft = {
      ...hydrateSplitDay({
        split,
        dayId,
        recent,
        useLast: useLastWeights,
        local,
        server,
        workouts,
        sessionDate,
      }),
      workoutDate: sessionDate,
    };
    const savedId = latest?.id ?? (local ? liveStored?.savedWorkoutId : null) ?? server?.id ?? null;
    draftDayIdRef.current = dayId;
    setLogMode("split");
    setHistorySession(false);
    setExpandedDayId(dayId);
    setExpandedExerciseKey(null);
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

  function changeLogDate(nextDate: string) {
    if (!nextDate) return;
    setLogDate(nextDate);
    logDateRef.current = nextDate;
    if (historySessionRef.current || draftRef.current.id) return;
    if (expandedDayIdRef.current) {
      setDraft((current) => ({ ...current, workoutDate: nextDate }));
    }
  }

  function hasCheckedSet(value: DraftWorkout): boolean {
    return value.exercises.some((exercise) => exercise.sets.some((set) => set.completed));
  }

  function splitDayForDraft(dayId: string | null, title: string) {
    return (
      splits.flatMap((split) => split.days).find((day) => day.id === dayId) ??
      splits.flatMap((split) => split.days).find((day) => namesMatch(day.name, title)) ??
      null
    );
  }

  function draftMatchesWorkout(
    stored: { savedWorkoutId: string | null; draftDayId?: string | null; expandedDayId: string | null; draft: DraftWorkout } | null,
    workout: Workout,
  ): boolean {
    if (!stored) return false;
    if (stored.savedWorkoutId === workout.id || stored.draft.id === workout.id) return true;
    if (stored.draft.workoutDate !== workout.workoutDate) return false;
    const day = splitDayForDraft(stored.draftDayId ?? stored.expandedDayId ?? null, stored.draft.title);
    return Boolean(day && namesMatch(day.name, workout.title)) || namesMatch(stored.draft.title, workout.title);
  }

  function isStaleSavedDraft(
    stored: { savedWorkoutId: string | null; draft: DraftWorkout } | null,
    source = workouts,
  ): boolean {
    if (!stored) return false;
    if (stored.savedWorkoutId) return !source.some((workout) => workout.id === stored.savedWorkoutId);
    if (!hasCheckedSet(stored.draft)) return false;
    return !source.some(
      (workout) =>
        workout.workoutDate === stored.draft.workoutDate && namesMatch(workout.title, stored.draft.title),
    );
  }

  function discardStaleDraft() {
    clearStoredDraft();
    draftDayIdRef.current = null;
    expandedDayIdRef.current = null;
    expandedExerciseKeyRef.current = null;
    const fresh = blankDraft();
    draftRef.current = fresh;
    setDraft(fresh);
    rememberSavedWorkoutId(null);
    setExpandedDayId(null);
    setExpandedExerciseKey(null);
    setSaveStatus(null);
    baselineRef.current = "";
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
      const splitSave = !historySessionRef.current && !current.id;
      if (splitSave && !hasCheckedSet(current)) {
        setSaving(false);
        return;
      }
      if (!existingId && splitSave) {
        existingId = await lookupTodaysWorkoutId(current.title, current.workoutDate);
      }
      const payload = workoutPayload(current, splitSave || hasCheckedSet(current));
      const response = await fetch(existingId ? `/api/workouts/${existingId}` : "/api/workouts", {
        method: existingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          existingId
            ? { ...payload, liveSession: splitSave }
            : { ...payload, upsertSameDay: splitSave, liveSession: splitSave },
        ),
      });
      if (!response.ok) throw new Error(await readError(response));
      await refresh();
      clearStoredDraft();
      draftDayIdRef.current = null;
      setDraft(blankDraft());
      rememberSavedWorkoutId(null);
      setExpandedDayId(null);
      setExpandedExerciseKey(null);
      setSaveStatus(null);
      baselineRef.current = "";
      const returnToProgress = historySessionRef.current || Boolean(current.id);
      setHistorySession(false);
      historySessionRef.current = false;
      setMessage(existingId ? "Workout updated." : "Workout saved.");
      if (returnToProgress) setTab("progress");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setError(null);
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    await autosaveChain.current;
    const deleted = pendingDelete;
    const response = await fetch(`/api/workouts/${deleted.id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      setError(await readError(response));
      return;
    }
    setPendingDelete(null);
    const stored = readStoredDraft();
    const liveDraft = {
      savedWorkoutId: savedWorkoutIdRef.current,
      draftDayId: draftDayIdRef.current,
      expandedDayId: expandedDayIdRef.current,
      draft: draftRef.current,
    };
    if (draftMatchesWorkout(stored, deleted) || draftMatchesWorkout(liveDraft, deleted) || draft.id === deleted.id) {
      discardStaleDraft();
    }
    await refresh();
    setMessage("Workout deleted.");
  }

  function editWorkout(workout: Workout) {
    const next = draftFromWorkout(workout);
    setDraft(next);
    baselineRef.current = draftFingerprint(next);
    setHistorySession(true);
    setExpandedDayId(null);
    setTab("log");
    setMessage(null);
  }

  function logWorkoutAgain(workout: Workout) {
    setDraft(draftFromWorkout(workout, true));
    setHistorySession(true);
    setExpandedDayId(null);
    setTab("log");
    setMessage(null);
  }

  const showHistoryForm = historySession || Boolean(draft.id);

  return (
    <div className="app">
      <LaunchSplash />
      <RestTimer startNonce={restNonce} resetNonce={restResetNonce} />
      <div className="app-scroll" data-app-scroll="">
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

        <TabBar
          tab={tab}
          logLabel={draft.id ? "Edit" : "Log"}
          progressNotice={progressNotice}
          onChange={(next) => {
            setTab(next);
            setMessage(null);
            setError(null);
          }}
        />

        {error ? <div className="banner error">{error}</div> : null}
        {message ? <div className="banner ok">{message}</div> : null}

        {loading ? <div className="card empty">Loading…</div> : null}

        {!loading ? (
          <section className="stack" hidden={tab !== "log"}>
            {showHistoryForm ? (
              <WorkoutForm
                draft={draft}
                setDraft={setDraft}
                library={library}
                recent={recent}
                titleChoices={titleChoices}
                lastWorkout={lastWorkout}
                saving={saving}
                heading={draft.id ? "Edit workout" : "Log workout"}
                saveStatus={draft.id ? saveStatus : null}
                onSave={saveWorkout}
              />
            ) : activeSplit ? (
              <div className="stack">
                <label className="log-split-line">
                  <span>
                    {activeSplit.name} · {formatDate(logDate)}
                  </span>
                  <input
                    className="session-date-input"
                    type="date"
                    value={logDate}
                    aria-label="Workout date"
                    onChange={(event) => changeLogDate(event.target.value)}
                    onClick={(event) => {
                      try {
                        event.currentTarget.showPicker();
                      } catch {
                        // Some browsers open the native picker from the tap itself.
                      }
                    }}
                  />
                </label>

                {activeSplit.days.some((day) => (day.weekdays ?? []).length > 0) ? (
                  <WeekStrip
                    split={activeSplit}
                    workouts={workouts}
                    peekWeekday={peekWeekday}
                    onPeek={(weekday) => {
                      const nextDate = weekday == null ? todayLocalIso() : dateForWeekday(todayLocalIso(), weekday);
                      setPeekWeekday(weekday);
                      setShowOtherWorkouts(false);
                      setLogDate(nextDate);
                      logDateRef.current = nextDate;
                      if (expandedDayId) {
                        setExpandedDayId(null);
                        setExpandedExerciseKey(null);
                        persistDraft();
                      }
                    }}
                  />
                ) : null}

                {(() => {
                  const scheduleOn = activeSplit.days.some((day) => (day.weekdays ?? []).length > 0);
                  const selectedWeekday = peekWeekday ?? isoWeekday(todayLocalIso());
                  const scheduledDays = scheduleOn
                    ? activeSplit.days.filter((day) => (day.weekdays ?? []).includes(selectedWeekday))
                    : activeSplit.days;
                  const otherDays = scheduleOn
                    ? activeSplit.days.filter((day) => !scheduledDays.some((item) => item.id === day.id))
                    : [];
                  const renderDay = (day: (typeof activeSplit.days)[number]) => {
                    const open = expandedDayId === day.id;
                    const scheduledToday = (day.weekdays ?? []).includes(isoWeekday(todayLocalIso()));
                    return (
                      <div className={`day-accordion${open ? " open" : ""}${scheduledToday ? " today" : ""}`} key={day.id}>
                        <button
                          type="button"
                          className="day-start prominent"
                          aria-expanded={open}
                          onClick={() => toggleSplitDay(day.id)}
                        >
                          <strong>
                            {day.name}
                            {scheduledToday ? <span className="today-badge">Today</span> : null}
                          </strong>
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
                              dayName={day.name}
                              openExerciseKey={expandedExerciseKey}
                              onOpenExercise={setExpandedExerciseKey}
                              onSetCompleted={() => setRestNonce((value) => value + 1)}
                              onSave={saveWorkout}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  };
                  return (
                    <>
                      {scheduleOn && scheduledDays.length === 0 ? (
                        <div className="card rest-day-card">
                          <strong>Rest day</strong>
                          <span>No workout scheduled for {weekdayLabel(selectedWeekday)}.</span>
                        </div>
                      ) : (
                        <div className="day-grid">{scheduledDays.map(renderDay)}</div>
                      )}
                      {scheduleOn && otherDays.length > 0 ? (
                        <>
                          <button
                            type="button"
                            className="other-workouts-pill"
                            aria-expanded={showOtherWorkouts}
                            onClick={() => setShowOtherWorkouts((open) => !open)}
                          >
                            {showOtherWorkouts
                              ? "Hide other days ▴"
                              : scheduledDays.length === 0
                                ? "Log another workout ▾"
                                : "Other split days ▾"}
                          </button>
                          {showOtherWorkouts ? <div className="day-grid">{otherDays.map(renderDay)}</div> : null}
                        </>
                      ) : null}
                    </>
                  );
                })()}
              </div>
            ) : (
              <div className="card empty stack">
                <p>No active split yet.</p>
                <button type="button" className="primary" onClick={() => setTab("splits")}>
                  Choose a split
                </button>
              </div>
            )}
          </section>
        ) : null}

        {!loading ? (
          <div hidden={tab !== "splits"}>
            <SplitsPanel
              splits={splits}
              library={library}
              onChanged={refresh}
              onStartDay={openSplitDay}
              onError={setError}
              onMessage={setMessage}
            />
          </div>
        ) : null}

        {!loading ? (
          <div hidden={tab !== "progress"}>
            <ProgressPanel
              progress={progress}
              workouts={workouts}
              recapNew={recapNew}
              active={tab === "progress"}
              onRecapViewed={markRecapViewed}
              formatDate={formatDate}
              formatSet={formatHistorySet}
              onEdit={editWorkout}
              onLogAgain={logWorkoutAgain}
              onDelete={setPendingDelete}
            />
          </div>
        ) : null}
      </div>
      </div>

      <div className="nav-dock" id="nav-dock" />

      {pendingDelete ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <strong>Delete {pendingDelete.title}?</strong>
            <p className="muted">This removes the workout from Past workouts.</p>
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
