import type { ExerciseKind, ProgressStatus, SetInput } from "./types";

/**
 * Progression rule, used by Progress badges, muscle percents, the line graph,
 * and the weekly recap so those views cannot disagree.
 *
 * Compare the top working set of the newer session with the top working set of
 * the older session:
 * - Higher weight is progress, even when reps drop (225×3 beats 185×5).
 * - Same weight: more reps is progress, fewer reps is a decline, equal reps is a plateau.
 * - Lower weight falls back to estimated 1RM, weight × (1 + reps/30).
 *   A move inside 1.5% counts as a plateau so tiny 1RM noise does not flip the badge.
 *
 * The percent shown is the weight change when weight rose, the rep change when
 * weight stayed the same, and the estimated-1RM change when weight fell.
 * Cardio compares distance, then duration, and treats a move inside 1.5% as held.
 */

export type TopSet = {
  weightLbs: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceMiles: number | null;
};

export type SetCompare = {
  changePct: number;
  direction: "progress" | "decline" | "plateau";
};

const E1RM_HOLD = 1.5;

export function estimatedOneRepMax(weightLbs: number, reps: number): number {
  if (weightLbs <= 0) return 0;
  if (reps <= 0) return weightLbs;
  return weightLbs * (1 + reps / 30);
}

export function topWorkingSet(kind: ExerciseKind, sets: SetInput[]): TopSet | null {
  let best: TopSet | null = null;
  for (const set of sets) {
    if (!best || setBeats(kind, set, best)) best = set;
  }
  return best;
}

function setBeats(kind: ExerciseKind, candidate: TopSet, current: TopSet): boolean {
  if (kind === "cardio") {
    const candidateDistance = candidate.distanceMiles ?? 0;
    const currentDistance = current.distanceMiles ?? 0;
    if (candidateDistance !== currentDistance) return candidateDistance > currentDistance;
    return (candidate.durationSeconds ?? 0) > (current.durationSeconds ?? 0);
  }
  const candidateWeight = candidate.weightLbs ?? 0;
  const currentWeight = current.weightLbs ?? 0;
  if (candidateWeight !== currentWeight) return candidateWeight > currentWeight;
  return (candidate.reps ?? 0) > (current.reps ?? 0);
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return roundPct(((current - previous) / previous) * 100);
}

function directionFromPct(changePct: number, holdWithin: number): SetCompare["direction"] {
  if (changePct > holdWithin) return "progress";
  if (changePct < -holdWithin) return "decline";
  return "plateau";
}

export function compareTopSets(kind: ExerciseKind, current: TopSet, previous: TopSet): SetCompare | null {
  if (kind === "cardio") {
    const currentDistance = current.distanceMiles ?? 0;
    const previousDistance = previous.distanceMiles ?? 0;
    if (currentDistance > 0 || previousDistance > 0) {
      const changePct = pctChange(currentDistance, previousDistance);
      if (changePct === null) return currentDistance > 0 ? { changePct: 100, direction: "progress" } : null;
      return { changePct, direction: directionFromPct(changePct, E1RM_HOLD) };
    }
    const changePct = pctChange(current.durationSeconds ?? 0, previous.durationSeconds ?? 0);
    if (changePct === null) return null;
    return { changePct, direction: directionFromPct(changePct, E1RM_HOLD) };
  }

  const currentWeight = current.weightLbs ?? 0;
  const previousWeight = previous.weightLbs ?? 0;
  const currentReps = current.reps ?? 0;
  const previousReps = previous.reps ?? 0;

  if (currentWeight > 0 && previousWeight > 0) {
    if (currentWeight > previousWeight) {
      const changePct = pctChange(currentWeight, previousWeight) ?? 0;
      return { changePct, direction: "progress" };
    }
    if (currentWeight < previousWeight) {
      const currentScore = estimatedOneRepMax(currentWeight, currentReps);
      const previousScore = estimatedOneRepMax(previousWeight, previousReps);
      const changePct = pctChange(currentScore, previousScore);
      if (changePct === null) return null;
      return { changePct, direction: directionFromPct(changePct, E1RM_HOLD) };
    }
    if (currentReps > previousReps) {
      const changePct = pctChange(currentReps, previousReps) ?? 0;
      return { changePct: changePct === 0 ? 0.1 : changePct, direction: "progress" };
    }
    if (currentReps < previousReps) {
      const changePct = pctChange(currentReps, previousReps) ?? 0;
      return { changePct: changePct === 0 ? -0.1 : changePct, direction: "decline" };
    }
    return { changePct: 0, direction: "plateau" };
  }

  if (currentWeight <= 0 && previousWeight <= 0 && (currentReps > 0 || previousReps > 0)) {
    if (currentReps > previousReps) {
      return { changePct: pctChange(currentReps, previousReps) ?? 0, direction: "progress" };
    }
    if (currentReps < previousReps) {
      return { changePct: pctChange(currentReps, previousReps) ?? 0, direction: "decline" };
    }
    return { changePct: 0, direction: "plateau" };
  }

  return null;
}

export function statusFromCompare(compare: SetCompare | null, sessions: number): ProgressStatus {
  if (sessions <= 0) return "none";
  if (sessions === 1 || compare === null) return "baseline";
  if (compare.direction === "progress") return "progressing";
  if (compare.direction === "decline") return "declining";
  return "plateaued";
}

/** Running index so each graph step moves the same way as compareTopSets. */
export function graphSeries(kind: ExerciseKind, tops: TopSet[]): number[] {
  if (tops.length === 0) return [];
  const values = [100];
  for (let index = 1; index < tops.length; index += 1) {
    const compare = compareTopSets(kind, tops[index], tops[index - 1]);
    const pct = compare?.changePct ?? 0;
    values.push(Math.round(values[index - 1] * (1 + pct / 100) * 10) / 10);
  }
  return values;
}

export function activeSplitExerciseNames(
  split: { days: { exercises: { name: string }[] }[] } | null,
): Set<string> | null {
  if (!split) return null;
  const names = new Set<string>();
  for (const day of split.days) {
    for (const exercise of day.exercises) {
      const key = exercise.name.trim().toLowerCase();
      if (key) names.add(key);
    }
  }
  return names;
}
