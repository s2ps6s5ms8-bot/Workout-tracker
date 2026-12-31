import { addDays, mondayOfWeek } from "./dates";
import { MUSCLE_GROUPS, muscleGroupFor } from "./muscles";
import { compareTopSets, topWorkingSet, type TopSet } from "./progression";
import type {
  ExerciseKind,
  ProgressStatus,
  Split,
  WeeklyRecap,
  WeeklyRecapLift,
  WeeklyRecapLine,
  WeeklyRecapMuscle,
  WeeklyRecapTip,
  Workout,
} from "./types";

type WeekWindow = {
  weekStart: string;
  weekEnd: string;
  prevStart: string;
  prevEnd: string;
};

type LiftSession = {
  date: string;
  createdAt: string;
  name: string;
  kind: ExerciseKind;
  muscle: string;
  top: TopSet;
};

function inRange(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

export function recapWeekWindow(today: string): WeekWindow {
  const currentStart = mondayOfWeek(today);
  return {
    weekStart: addDays(currentStart, -7),
    weekEnd: addDays(currentStart, -1),
    prevStart: addDays(currentStart, -14),
    prevEnd: addDays(currentStart, -8),
  };
}

function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatWeekRange(start: string, end: string): string {
  const startLabel = formatDay(start);
  const endLabel = formatDay(end);
  const startMonth = startLabel.split(" ")[0];
  const endMonth = endLabel.split(" ")[0];
  if (startMonth === endMonth) return `${startLabel}–${end.split("-")[2]?.replace(/^0/, "")}`;
  return `${startLabel}–${endLabel}`;
}

function formatLoad(kind: ExerciseKind, set: TopSet, withUnit: boolean): string {
  if (kind === "cardio") {
    if (set.distanceMiles && set.distanceMiles > 0) return withUnit ? `${set.distanceMiles} mi` : `${set.distanceMiles}`;
    if (set.durationSeconds && set.durationSeconds > 0) {
      const minutes = Math.round(set.durationSeconds / 60);
      return withUnit ? `${minutes} min` : `${minutes}`;
    }
  }
  if (set.weightLbs && set.weightLbs > 0) {
    if (set.reps) return `${set.weightLbs}×${set.reps}`;
    return withUnit ? `${set.weightLbs} lb` : `${set.weightLbs}`;
  }
  if (set.reps) return withUnit ? `${set.reps} reps` : `${set.reps}`;
  return "logged";
}

function scheduledSessions(split: Split | null): number | null {
  if (!split) return null;
  const assigned = split.days.some((day) => day.weekdays.length > 0);
  if (!assigned) return null;
  return split.days.reduce((sum, day) => sum + day.weekdays.length, 0);
}

function splitDays(split: Split | null) {
  if (!split) return [];
  const scheduled = split.days.filter((day) => day.weekdays.length > 0);
  return scheduled.length > 0 ? scheduled : split.days;
}

function splitMuscles(split: Split | null): string[] {
  const names = new Set<string>();
  for (const day of splitDays(split)) {
    for (const exercise of day.exercises) {
      const group = muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, day.name);
      if (group) names.add(group);
    }
  }
  return [...names];
}

function plannedLiftForMuscle(split: Split | null, muscle: string): { exercise: string; day: string } | null {
  for (const day of splitDays(split)) {
    for (const exercise of day.exercises) {
      if (muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, day.name) === muscle) {
        return { exercise: exercise.name, day: day.name };
      }
    }
  }
  return null;
}

function sessionsThrough(workouts: Workout[], end: string): Map<string, LiftSession[]> {
  const byName = new Map<string, LiftSession[]>();
  const ordered = [...workouts]
    .filter((workout) => workout.workoutDate <= end)
    .sort((a, b) => a.workoutDate.localeCompare(b.workoutDate) || a.createdAt.localeCompare(b.createdAt));
  for (const workout of ordered) {
    for (const exercise of workout.exercises) {
      const top = topWorkingSet(exercise.kind, exercise.sets);
      if (!top) continue;
      const key = exercise.name.toLowerCase();
      const list = byName.get(key) ?? [];
      list.push({
        date: workout.workoutDate,
        createdAt: workout.createdAt,
        name: exercise.name,
        kind: exercise.kind,
        muscle: muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, workout.title) ?? "",
        top,
      });
      byName.set(key, list);
    }
  }
  return byName;
}

function lastInRange(sessions: LiftSession[], start: string, end: string): LiftSession | null {
  for (let index = sessions.length - 1; index >= 0; index -= 1) {
    if (inRange(sessions[index].date, start, end)) return sessions[index];
  }
  return null;
}

function priorBestWeight(sessions: LiftSession[], current: LiftSession): number | null {
  let best: number | null = null;
  for (const session of sessions) {
    const earlier =
      session.date < current.date || (session.date === current.date && session.createdAt < current.createdAt);
    if (!earlier) continue;
    const weight = session.top.weightLbs ?? 0;
    if (weight > 0 && (best === null || weight > best)) best = weight;
  }
  return best;
}

function statusFromDirection(direction: "progress" | "decline" | "plateau" | null): ProgressStatus {
  if (direction === "progress") return "progressing";
  if (direction === "decline") return "declining";
  if (direction === "plateau") return "plateaued";
  return "baseline";
}

function liftChange(current: LiftSession, previous: LiftSession | null): string {
  const load = formatLoad(current.kind, current.top, true);
  if (!previous) return load;
  const compare = compareTopSets(current.kind, current.top, previous.top);
  if (!compare || compare.direction === "plateau") return `${load} · held`;
  if ((current.top.weightLbs ?? 0) > 0 && current.top.weightLbs === previous.top.weightLbs) {
    return `${previous.top.weightLbs} lb · ${previous.top.reps ?? "—"} → ${current.top.reps ?? "—"}`;
  }
  if (
    (current.top.reps ?? null) === (previous.top.reps ?? null) &&
    (current.top.weightLbs ?? 0) > 0 &&
    (previous.top.weightLbs ?? 0) > 0
  ) {
    return `${previous.top.weightLbs} → ${current.top.weightLbs} lb`;
  }
  return `${formatLoad(previous.kind, previous.top, true)} → ${formatLoad(current.kind, current.top, true)}`;
}

function bestRepsAtWeight(sessions: LiftSession[], weight: number): number | null {
  let best: number | null = null;
  for (const session of sessions) {
    if ((session.top.weightLbs ?? 0) !== weight) continue;
    const reps = session.top.reps ?? 0;
    if (reps > 0 && (best === null || reps > best)) best = reps;
  }
  return best;
}

function workingBadge(current: LiftSession, prior: LiftSession | null, earlier: LiftSession[]): string | null {
  const weight = current.top.weightLbs ?? 0;
  const reps = current.top.reps ?? 0;
  const previousBest = priorBestWeight(earlier, current);
  if (weight > 0 && previousBest !== null && weight > previousBest) return "Weight PR";
  if (weight > 0 && reps > 0) {
    const bestReps = bestRepsAtWeight(earlier, weight);
    if (bestReps !== null && reps > bestReps) return "Rep PR";
  }
  if (!prior) return null;
  const priorWeight = prior.top.weightLbs ?? 0;
  const priorReps = prior.top.reps ?? 0;
  if (weight > priorWeight && priorWeight > 0) return `+${Math.round((weight - priorWeight) * 10) / 10} lb`;
  if (weight === priorWeight && reps > priorReps) return `+${reps - priorReps} reps`;
  if (current.kind === "cardio") {
    const currentDistance = current.top.distanceMiles ?? 0;
    const priorDistance = prior.top.distanceMiles ?? 0;
    if (currentDistance > priorDistance) return `+${Math.round((currentDistance - priorDistance) * 10) / 10} mi`;
    const currentMin = Math.round((current.top.durationSeconds ?? 0) / 60);
    const priorMin = Math.round((prior.top.durationSeconds ?? 0) / 60);
    if (currentMin > priorMin) return `+${currentMin - priorMin} min`;
  }
  if (weight <= 0 && reps > priorReps) return `+${reps - priorReps} reps`;
  return "Up";
}

function workOnTip(current: LiftSession, prior: LiftSession | null, status: ProgressStatus): string | null {
  if (!prior || (status !== "declining" && status !== "plateaued")) return null;
  const load = formatLoad(current.kind, current.top, true);
  const before = formatLoad(prior.kind, prior.top, true);
  if (status === "declining") {
    const weight = current.top.weightLbs ?? 0;
    const priorWeight = prior.top.weightLbs ?? 0;
    if (weight > 0 && priorWeight > weight) {
      const deload = Math.max(5, Math.round((weight * 0.9) / 5) * 5);
      return `${before} → ${load}. Drop back to ${deload} lb and rebuild.`;
    }
    if ((current.top.reps ?? 0) < (prior.top.reps ?? 0) && weight === priorWeight) {
      return `${weight} lb · ${prior.top.reps} → ${current.top.reps} reps. Keep ${weight} lb and get the reps back.`;
    }
    return `${before} → ${load}. Repeat ${before} before adding load.`;
  }
  const reps = current.top.reps ?? 0;
  if (current.kind !== "cardio" && reps > 0 && reps <= 5) return `Held at ${load}. Add a rep before more weight.`;
  if (current.kind !== "cardio" && reps >= 12) return `Held at ${load}. Add a set.`;
  if (current.kind !== "cardio" && (current.top.weightLbs ?? 0) > 0) return `Held at ${load}. Add 5 lb or one rep.`;
  return `Held at ${load}. Add a set.`;
}

function emptyRecap(today: string): WeeklyRecap {
  const nextMonday = addDays(mondayOfWeek(today), 7);
  return {
    ready: false,
    weekStart: null,
    weekEnd: null,
    weekLabel: null,
    headline: "Weekly recap",
    windowNote: null,
    overall: `First recap ${formatDay(nextMonday)}.`,
    comparisonNote: null,
    keepDoing: [],
    workOn: [],
    records: [],
    muscles: [],
    lifts: [],
    tips: [],
  };
}

export function buildWeeklyRecap(workouts: Workout[], split: Split | null, today: string): WeeklyRecap {
  const window = recapWeekWindow(today);
  const completedWorkouts = workouts.filter((workout) => workout.workoutDate <= window.weekEnd);
  if (completedWorkouts.length === 0) return emptyRecap(today);

  const weekWorkouts = workouts.filter((workout) => inRange(workout.workoutDate, window.weekStart, window.weekEnd));
  const prevWorkouts = workouts.filter((workout) => inRange(workout.workoutDate, window.prevStart, window.prevEnd));
  const hasComparison = prevWorkouts.length > 0;
  const scheduled = scheduledSessions(split);
  const logged = weekWorkouts.length;
  const weekLabel = formatWeekRange(window.weekStart, window.weekEnd);
  const prevLabel = formatWeekRange(window.prevStart, window.prevEnd);
  const byLift = sessionsThrough(workouts, window.weekEnd);

  const planned = new Set(splitMuscles(split));
  const trained = new Set<string>();
  const trainedBefore = new Set<string>();
  for (const sessions of byLift.values()) {
    for (const session of sessions) {
      if (!session.muscle) continue;
      if (inRange(session.date, window.weekStart, window.weekEnd)) trained.add(session.muscle);
      else trainedBefore.add(session.muscle);
    }
  }

  const lifts: WeeklyRecapLift[] = [];
  const keepDoing: { line: WeeklyRecapLine; weight: number }[] = [];
  const workOn: { line: WeeklyRecapLine; weight: number }[] = [];
  const tips: WeeklyRecapTip[] = [];
  const muscleBuckets = new Map<string, WeeklyRecapLift[]>();

  for (const sessions of byLift.values()) {
    const current = lastInRange(sessions, window.weekStart, window.weekEnd);
    if (!current) continue;
    const earlier = sessions.filter(
      (session) =>
        session.date < current.date || (session.date === current.date && session.createdAt < current.createdAt),
    );
    const prior = earlier[earlier.length - 1] ?? null;
    const finish = prior ? compareTopSets(current.kind, current.top, prior.top) : null;
    // A lift can beat last week and still stall on the last session of this week.
    // The finishing comparison is what Progress shows, so the recap uses it too.
    const decided = finish;
    const previousBest = priorBestWeight(sessions, current);
    const pr = (current.top.weightLbs ?? 0) > 0 && previousBest !== null && (current.top.weightLbs ?? 0) > previousBest;
    const change = liftChange(current, prior);
    const text = `${current.name} ${change}`;
    const status = prior ? statusFromDirection(decided?.direction ?? null) : "baseline";
    const working = status === "progressing" || status === "baseline";
    const lift: WeeklyRecapLift = {
      name: current.name,
      muscle: current.muscle === "Other / Cardio" ? "Cardio" : current.muscle,
      text,
      change,
      status,
      pr,
      working,
      badge: working ? workingBadge(current, prior, earlier) : null,
    };
    lifts.push(lift);
    if (current.muscle) {
      const bucket = muscleBuckets.get(current.muscle) ?? [];
      bucket.push(lift);
      muscleBuckets.set(current.muscle, bucket);
    }
    const line = { text, pr };
    const weight = Math.abs(decided?.changePct ?? 0) + 1;
    if (!prior) {
      keepDoing.push({ line, weight });
    } else if (lift.status === "progressing" || lift.status === "baseline") {
      keepDoing.push({ line, weight: weight + 10 });
    } else {
      workOn.push({ line, weight: weight + (lift.status === "declining" ? 10 : 0) });
    }
    const tip = workOnTip(current, prior, status);
    if (tip) {
      tips.push({
        lift: current.name,
        muscle: current.muscle === "Other / Cardio" ? "Cardio" : current.muscle || "Lift",
        text: tip,
      });
    }
  }

  const muscleNames = [...MUSCLE_GROUPS, "Other / Cardio"];
  const muscles: WeeklyRecapMuscle[] = [];
  for (const name of muscleNames) {
    const bucket = muscleBuckets.get(name) ?? [];
    const relevant = planned.has(name) || trained.has(name) || trainedBefore.has(name);
    if (!relevant) continue;
    if (bucket.length === 0) {
      const plannedLift = plannedLiftForMuscle(split, name);
      if (planned.has(name) || trainedBefore.has(name)) {
        const text = plannedLift ? `${name}: no sets. Add ${plannedLift.exercise}.` : `${name}: no sets.`;
        workOn.push({ line: { text, pr: false }, weight: 100 });
        muscles.push({ name, note: "no sets", status: "declining" });
        tips.push({
          lift: plannedLift?.exercise ?? name,
          muscle: name === "Other / Cardio" ? "Cardio" : name,
          text: plannedLift ? `Missed. Add ${plannedLift.exercise}.` : "Missed.",
        });
      }
      continue;
    }
    const declining = bucket.filter((lift) => lift.status === "declining").length;
    const held = bucket.filter((lift) => lift.status === "plateaued").length;
    const progressing = bucket.filter((lift) => lift.status === "progressing").length;
    const status: ProgressStatus =
      declining > 0 ? "declining" : held > 0 && progressing === 0 ? "plateaued" : progressing > 0 ? "progressing" : "baseline";
    const note =
      status === "declining"
        ? `${declining} down`
        : status === "plateaued"
          ? `${held} held`
          : status === "progressing"
            ? `${progressing} up`
            : "baseline";
    muscles.push({ name: name === "Other / Cardio" ? "Cardio" : name, note, status });
  }

  const records = lifts.filter((lift) => lift.pr).map((lift) => `${lift.name} PR`);
  const attendance = scheduled !== null ? `${logged} workouts · ${scheduled} scheduled` : `${logged} workouts`;

  let trendSentence: string;
  if (!hasComparison) trendSentence = "no prior week";
  else if (logged === 0) trendSentence = "no sessions";
  else if (workOn.some((item) => item.line.text.includes("→") || item.line.text.includes("held"))) {
    const slipped = lifts.some((lift) => lift.status === "declining");
    trendSentence = slipped ? "slipped" : "held";
  } else if (lifts.some((lift) => lift.status === "progressing")) trendSentence = "moved forward";
  else trendSentence = "held";

  if (logged === 0) {
    workOn.unshift({ line: { text: "Log the split sessions.", pr: false }, weight: 200 });
  }

  const pick = (items: { line: WeeklyRecapLine; weight: number }[]) =>
    [...items].sort((a, b) => b.weight - a.weight).slice(0, 4).map((item) => item.line);

  return {
    ready: true,
    weekStart: window.weekStart,
    weekEnd: window.weekEnd,
    weekLabel,
    headline: "Weekly recap",
    windowNote: hasComparison ? `${weekLabel} vs ${prevLabel}` : `${weekLabel} · no prior week`,
    overall: `${attendance} · ${trendSentence}`,
    comparisonNote: "Last session that week vs the session before it.",
    keepDoing: pick(keepDoing),
    workOn: pick(workOn),
    records: records.slice(0, 4),
    muscles,
    lifts: lifts.sort((a, b) => a.muscle.localeCompare(b.muscle) || a.name.localeCompare(b.name)),
    tips: tips.filter((tip, index, list) => list.findIndex((item) => item.lift === tip.lift && item.text === tip.text) === index).slice(0, 6),
  };
}
