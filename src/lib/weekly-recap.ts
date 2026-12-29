import { addDays, mondayOfWeek } from "./dates";
import { MUSCLE_GROUPS, muscleGroupFor } from "./muscles";
import type {
  ExerciseKind,
  SetInput,
  Split,
  WeeklyRecap,
  WeeklyRecapMuscle,
  Workout,
} from "./types";

const MOVE_THRESHOLD = 1.5;

type WeekWindow = {
  weekStart: string;
  weekEnd: string;
  prevStart: string;
  prevEnd: string;
};

type LiftWeek = {
  name: string;
  kind: ExerciseKind;
  muscle: string;
  score: number;
  bestSet: SetInput;
  sessions: number;
};

function setScore(kind: ExerciseKind, set: SetInput): number | null {
  if (kind === "cardio") {
    if (set.distanceMiles && set.distanceMiles > 0) return set.distanceMiles;
    if (set.durationSeconds && set.durationSeconds > 0) return set.durationSeconds;
    return null;
  }
  const weight = set.weightLbs ?? 0;
  const reps = set.reps ?? 0;
  if (weight > 0 && reps > 0) return weight * (1 + reps / 30);
  if (weight > 0) return weight;
  if (reps > 0) return reps;
  return null;
}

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

function formatLoad(kind: ExerciseKind, set: SetInput, withUnit: boolean): string {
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

function sameReps(current: SetInput, previous: SetInput): boolean {
  return (current.reps ?? null) === (previous.reps ?? null);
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

function liftsInWeek(workouts: Workout[], start: string, end: string): Map<string, LiftWeek> {
  const lifts = new Map<string, LiftWeek>();
  for (const workout of workouts) {
    if (!inRange(workout.workoutDate, start, end)) continue;
    const seen = new Set<string>();
    for (const exercise of workout.exercises) {
      const key = exercise.name.toLowerCase();
      let bestScore: number | null = null;
      let bestSet: SetInput | null = null;
      for (const set of exercise.sets) {
        const score = setScore(exercise.kind, set);
        if (score === null) continue;
        if (bestScore === null || score > bestScore) {
          bestScore = score;
          bestSet = set;
        }
      }
      if (bestScore === null || !bestSet) continue;
      const current = lifts.get(key);
      const sessions = (current?.sessions ?? 0) + (seen.has(key) ? 0 : 1);
      seen.add(key);
      if (!current || bestScore > current.score) {
        lifts.set(key, {
          name: exercise.name,
          kind: exercise.kind,
          muscle: muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, workout.title) ?? "",
          score: bestScore,
          bestSet,
          sessions,
        });
      } else {
        current.sessions = sessions;
      }
    }
  }
  return lifts;
}

function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function trendFromChange(change: number | null): "forward" | "held" | "slipped" | null {
  if (change === null) return null;
  if (change > MOVE_THRESHOLD) return "forward";
  if (change < -MOVE_THRESHOLD) return "slipped";
  return "held";
}

function liftChangeNote(current: LiftWeek, previous: LiftWeek | null, hasComparison: boolean): string {
  const currentLoad = formatLoad(current.kind, current.bestSet, true);
  if (!hasComparison || !previous) {
    return current.bestSet.weightLbs
      ? `${current.name} ${current.bestSet.weightLbs} lb · new`
      : `${current.name} ${currentLoad} · new`;
  }
  const trend = trendFromChange(changePct(current.score, previous.score));
  if (trend === "held") return `${current.name} ${currentLoad} · held`;
  if (sameReps(current.bestSet, previous.bestSet) && (current.bestSet.weightLbs ?? 0) > 0) {
    return `${current.name} ${previous.bestSet.weightLbs} → ${current.bestSet.weightLbs} lb`;
  }
  return `${current.name} ${formatLoad(previous.kind, previous.bestSet, true)} → ${formatLoad(current.kind, current.bestSet, true)}`;
}

function priorBest(workouts: Workout[], before: string, name: string, kind: ExerciseKind): number | null {
  let best: number | null = null;
  for (const workout of workouts) {
    if (workout.workoutDate >= before) continue;
    for (const exercise of workout.exercises) {
      if (exercise.name.toLowerCase() !== name.toLowerCase()) continue;
      for (const set of exercise.sets) {
        const score = setScore(kind, set);
        if (score !== null && (best === null || score > best)) best = score;
      }
    }
  }
  return best;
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
  };
}

export function buildWeeklyRecap(workouts: Workout[], split: Split | null, today: string): WeeklyRecap {
  const window = recapWeekWindow(today);
  const completedWorkouts = workouts.filter((workout) => workout.workoutDate <= window.weekEnd);
  if (completedWorkouts.length === 0) return emptyRecap(today);

  const weekWorkouts = workouts.filter((workout) => inRange(workout.workoutDate, window.weekStart, window.weekEnd));
  const prevWorkouts = workouts.filter((workout) => inRange(workout.workoutDate, window.prevStart, window.prevEnd));
  const weekLifts = liftsInWeek(workouts, window.weekStart, window.weekEnd);
  const prevLifts = liftsInWeek(workouts, window.prevStart, window.prevEnd);
  const hasComparison = prevWorkouts.length > 0;
  const scheduled = scheduledSessions(split);
  const logged = weekWorkouts.length;
  const weekLabel = formatWeekRange(window.weekStart, window.weekEnd);
  const prevLabel = formatWeekRange(window.prevStart, window.prevEnd);

  const muscleNames = [...MUSCLE_GROUPS, "Other / Cardio"].filter((name, index, list) => list.indexOf(name) === index);
  const planned = new Set(splitMuscles(split));
  const trained = new Set([...weekLifts.values()].map((lift) => lift.muscle));
  const trainedBefore = new Set<string>(
    completedWorkouts.flatMap((workout) =>
      workout.exercises.flatMap((exercise) => {
        const group = muscleGroupFor(exercise.name, exercise.kind, exercise.muscleGroup, workout.title);
        return group ? [group] : [];
      }),
    ),
  );

  const muscles: WeeklyRecapMuscle[] = [];
  const keepDoing: { text: string; weight: number }[] = [];
  const workOn: { text: string; weight: number }[] = [];
  const comparableChanges: number[] = [];
  const mentioned = new Set<string>();

  for (const name of muscleNames) {
    const weekMuscleLifts = [...weekLifts.values()].filter((lift) => lift.muscle === name);
    const prevMuscleLifts = [...prevLifts.values()].filter((lift) => lift.muscle === name);
    const relevant = planned.has(name) || trained.has(name) || trainedBefore.has(name) || prevMuscleLifts.length > 0;
    if (!relevant) continue;

    if (weekMuscleLifts.length === 0) {
      const plannedLift = plannedLiftForMuscle(split, name);
      const skipped = planned.has(name) || prevMuscleLifts.length > 0;
      if (skipped) {
        workOn.push({
          text: plannedLift ? `${name}: no sets. Add ${plannedLift.exercise}.` : `${name}: no sets.`,
          weight: 100,
        });
      }
      continue;
    }

    for (const lift of weekMuscleLifts) {
      const previous = prevLifts.get(lift.name.toLowerCase()) ?? null;
      const change = previous ? changePct(lift.score, previous.score) : null;
      if (change !== null) comparableChanges.push(change);
      const trend = trendFromChange(change);
      const text = liftChangeNote(lift, previous, hasComparison);
      const weight = Math.abs(change ?? 0) + lift.score / 1000;
      mentioned.add(lift.name.toLowerCase());
      if (!hasComparison || trend === null || trend === "forward") {
        keepDoing.push({ text, weight: trend === "forward" ? weight + 10 : weight });
      } else {
        workOn.push({ text, weight: weight + (trend === "slipped" ? 10 : 0) });
      }
    }
  }

  const records: string[] = [];
  for (const lift of weekLifts.values()) {
    const previous = priorBest(workouts, window.weekStart, lift.name, lift.kind);
    if (previous !== null && lift.score > previous && !mentioned.has(lift.name.toLowerCase())) {
      records.push(
        lift.bestSet.weightLbs
          ? `${lift.name} PR ${lift.bestSet.weightLbs} lb`
          : `${lift.name} PR ${formatLoad(lift.kind, lift.bestSet, true)}`,
      );
    }
  }

  const attendance = scheduled !== null ? `${logged} workouts · ${scheduled} scheduled` : `${logged} workouts`;

  let trendSentence: string;
  if (!hasComparison) {
    trendSentence = "no prior week";
  } else if (logged === 0) {
    trendSentence = "no sessions";
  } else if (comparableChanges.length === 0) {
    trendSentence = "not enough overlap";
  } else {
    const overallChange = comparableChanges.reduce((sum, value) => sum + value, 0) / comparableChanges.length;
    const trend = trendFromChange(overallChange);
    if (scheduled !== null && logged < scheduled && trend !== "forward") {
      trendSentence = "missed sessions";
    } else if (trend === "forward") {
      trendSentence = "moved forward";
    } else if (trend === "slipped") {
      trendSentence = "slipped";
    } else {
      trendSentence = "held";
    }
  }

  if (logged === 0) {
    workOn.unshift({ text: "Log the split sessions.", weight: 200 });
  }

  const pick = (items: { text: string; weight: number }[]) =>
    [...items].sort((a, b) => b.weight - a.weight).slice(0, 4).map((item) => item.text);

  return {
    ready: true,
    weekStart: window.weekStart,
    weekEnd: window.weekEnd,
    weekLabel,
    headline: "Weekly recap",
    windowNote: hasComparison ? `${weekLabel} vs ${prevLabel}` : `${weekLabel} · no prior week`,
    overall: `${attendance} · ${trendSentence}`,
    comparisonNote: null,
    keepDoing: pick(keepDoing),
    workOn: pick(workOn),
    records: records.slice(0, 3),
    muscles,
  };
}
