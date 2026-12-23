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

function pluralMuscle(name: string): boolean {
  return name === "Legs" || name === "Shoulders" || name === "Biceps" || name === "Triceps";
}

function movedLine(name: string, verb: string): string {
  return `${name} ${verb}.`;
}

function joinNames(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function scheduledSessions(split: Split | null): number | null {
  if (!split) return null;
  const assigned = split.days.some((day) => day.weekdays.length > 0);
  if (!assigned) return null;
  return split.days.reduce((sum, day) => sum + day.weekdays.length, 0);
}

function splitMuscles(split: Split | null): string[] {
  if (!split) return [];
  const scheduledDays = split.days.filter((day) => day.weekdays.length > 0);
  const days = scheduledDays.length > 0 ? scheduledDays : split.days;
  const names = new Set<string>();
  for (const day of days) {
    for (const exercise of day.exercises) {
      names.add(muscleGroupFor(exercise.name, exercise.kind));
    }
  }
  return [...names];
}

function liftsInWeek(workouts: Workout[], start: string, end: string): Map<string, LiftWeek> {
  const lifts = new Map<string, LiftWeek>();
  for (const workout of workouts) {
    if (!inRange(workout.workoutDate, start, end)) continue;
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
      if (!current || bestScore > current.score) {
        lifts.set(key, {
          name: exercise.name,
          kind: exercise.kind,
          muscle: muscleGroupFor(exercise.name, exercise.kind),
          score: bestScore,
          bestSet,
        });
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

function formatPr(lift: LiftWeek): string {
  if (lift.kind === "cardio") {
    if (lift.bestSet.distanceMiles && lift.bestSet.distanceMiles > 0) {
      return `${lift.name} ${lift.bestSet.distanceMiles} mi`;
    }
    if (lift.bestSet.durationSeconds && lift.bestSet.durationSeconds > 0) {
      return `${lift.name} ${Math.round(lift.bestSet.durationSeconds / 60)} min`;
    }
  }
  if (lift.bestSet.weightLbs && lift.bestSet.weightLbs > 0) {
    return lift.bestSet.reps
      ? `${lift.name} ${lift.bestSet.weightLbs} lb × ${lift.bestSet.reps}`
      : `${lift.name} ${lift.bestSet.weightLbs} lb`;
  }
  if (lift.bestSet.reps) return `${lift.name} ${lift.bestSet.reps} reps`;
  return lift.name;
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
    overall: `Your first weekly recap appears ${formatDay(nextMonday)}, after this week ends.`,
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

  const muscleNames = [
    ...MUSCLE_GROUPS,
    "Other / Cardio",
  ].filter((name, index, list) => list.indexOf(name) === index);

  const planned = new Set(splitMuscles(split));
  const trained = new Set([...weekLifts.values()].map((lift) => lift.muscle));
  const trainedBefore = new Set<string>(
    completedWorkouts.flatMap((workout) =>
      workout.exercises.map((exercise) => muscleGroupFor(exercise.name, exercise.kind)),
    ),
  );

  const muscles: WeeklyRecapMuscle[] = [];
  const keepDoing: string[] = [];
  const workOn: string[] = [];
  const comparableChanges: number[] = [];

  for (const name of muscleNames) {
    const weekMuscleLifts = [...weekLifts.values()].filter((lift) => lift.muscle === name);
    const prevMuscleLifts = [...prevLifts.values()].filter((lift) => lift.muscle === name);
    const relevant = planned.has(name) || trained.has(name) || trainedBefore.has(name) || prevMuscleLifts.length > 0;
    if (!relevant) continue;

    if (weekMuscleLifts.length === 0) {
      const note = planned.has(name) || prevMuscleLifts.length > 0
        ? `${name} ${pluralMuscle(name) ? "were" : "was"} skipped. Put ${pluralMuscle(name) ? "them" : "it"} back on next week.`
        : `${name} ${pluralMuscle(name) ? "were" : "was"} not trained.`;
      muscles.push({ name, note });
      if (planned.has(name) || prevMuscleLifts.length > 0) {
        workOn.push(`Train ${name}. It was skipped last week.`);
      }
      continue;
    }

    const changes: number[] = [];
    for (const lift of weekMuscleLifts) {
      const previous = prevLifts.get(lift.name.toLowerCase());
      if (!previous) continue;
      const change = changePct(lift.score, previous.score);
      if (change !== null) changes.push(change);
    }
    const avg = changes.length === 0 ? null : changes.reduce((sum, value) => sum + value, 0) / changes.length;
    if (avg !== null) comparableChanges.push(avg);
    const trend = trendFromChange(avg);

    if (!hasComparison || trend === null) {
      const note = `${name} ${pluralMuscle(name) ? "were" : "was"} trained. Keep showing up for ${pluralMuscle(name) ? "them" : "it"}.`;
      muscles.push({ name, note });
      keepDoing.push(`Keep training ${name}. You got the work in.`);
      continue;
    }
    if (trend === "forward") {
      muscles.push({ name, note: `${name} moved forward. Keep the same approach.` });
      keepDoing.push(`Keep training ${name}. ${pluralMuscle(name) ? "They" : "It"} moved forward last week.`);
      continue;
    }
    if (trend === "slipped") {
      muscles.push({ name, note: `${name} slipped. Rebuild with clean reps next week.` });
      workOn.push(`Give ${name} extra attention. ${pluralMuscle(name) ? "They" : "It"} slipped last week.`);
      continue;
    }
    muscles.push({ name, note: `${movedLine(name, "held steady")} Add a rep or a little load next week.` });
    workOn.push(`Nudge ${name} forward. ${pluralMuscle(name) ? "They" : "It"} held steady last week.`);
  }

  const records: string[] = [];
  for (const lift of weekLifts.values()) {
    const previous = priorBest(workouts, window.weekStart, lift.name, lift.kind);
    if (previous !== null && lift.score > previous) records.push(formatPr(lift));
  }

  let attendance = `You logged ${logged} workout${logged === 1 ? "" : "s"}.`;
  if (scheduled !== null) {
    attendance += ` Your split scheduled ${scheduled}.`;
  }

  let trendSentence: string;
  if (!hasComparison) {
    trendSentence = "This recap covers last week on its own.";
  } else if (logged === 0) {
    trendSentence = "The week slipped because no workouts were logged.";
  } else if (comparableChanges.length === 0) {
    trendSentence = "There is not enough overlap with the week before to call a trend.";
  } else {
    const overallChange = comparableChanges.reduce((sum, value) => sum + value, 0) / comparableChanges.length;
    const trend = trendFromChange(overallChange);
    if (scheduled !== null && logged < scheduled && trend !== "forward") {
      trendSentence = "The week slipped on attendance.";
    } else if (trend === "forward") {
      trendSentence = "The week as a whole moved forward.";
    } else if (trend === "slipped") {
      trendSentence = "The week as a whole slipped.";
    } else {
      trendSentence = "The week as a whole held steady.";
    }
  }

  if (keepDoing.length === 0 && trained.size > 0 && hasComparison) {
    keepDoing.push(`Keep the sessions you finished for ${joinNames([...trained])}.`);
  }
  if (workOn.length === 0 && logged > 0) {
    workOn.push("Keep the same weekly rhythm and look for one small improvement.");
  }
  if (logged === 0) {
    workOn.unshift("Log the sessions on your split next week.");
  }

  return {
    ready: true,
    weekStart: window.weekStart,
    weekEnd: window.weekEnd,
    weekLabel: formatWeekRange(window.weekStart, window.weekEnd),
    headline: "Weekly recap",
    overall: `${attendance} ${trendSentence}`,
    comparisonNote: hasComparison ? null : "No earlier week to compare against.",
    keepDoing: keepDoing.slice(0, 4),
    workOn: workOn.slice(0, 4),
    records: records.slice(0, 4),
    muscles,
  };
}
