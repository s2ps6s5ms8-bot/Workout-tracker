import { todayLocalIso } from "@/lib/dates";
import { namesMatch } from "@/lib/library";
import type {
  ExerciseKind,
  RecentExercise,
  SetInput,
  Split,
  Workout,
} from "@/lib/types";

export type DraftSet = {
  key: string;
  reps: string;
  weightLbs: string;
  durationMin: string;
  distanceMiles: string;
  completed?: boolean;
};

export type DraftExercise = {
  key: string;
  name: string;
  kind: ExerciseKind;
  sets: DraftSet[];
  libraryOpen: boolean;
  libraryQuery: string;
};

export type DraftWorkout = {
  id?: string;
  title: string;
  workoutDate: string;
  notes: string;
  exercises: DraftExercise[];
};

export function uid(): string {
  return crypto.randomUUID();
}

export function emptySet(from?: Partial<DraftSet>): DraftSet {
  return {
    key: uid(),
    reps: from?.reps ?? "",
    weightLbs: from?.weightLbs ?? "",
    durationMin: from?.durationMin ?? "",
    distanceMiles: from?.distanceMiles ?? "",
  };
}

export function emptyExercise(kind: ExerciseKind = "strength"): DraftExercise {
  return {
    key: uid(),
    name: "",
    kind,
    sets: [emptySet()],
    libraryOpen: false,
    libraryQuery: "",
  };
}

export function blankDraft(): DraftWorkout {
  return {
    title: "",
    workoutDate: todayLocalIso(),
    notes: "",
    exercises: [emptyExercise()],
  };
}

export function numOrNull(value: string, integer = false): number | null {
  if (value.trim() === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return integer ? Math.round(num) : num;
}

export function setFromDraft(set: DraftSet, kind: ExerciseKind): SetInput {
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

export function lastSetFromRecent(recent: RecentExercise[], name: string): RecentExercise | undefined {
  return recent.find((exercise) => namesMatch(exercise.name, name));
}

export function draftFromSplitDay(
  split: Split,
  dayId: string,
  recent: RecentExercise[],
  useLast: boolean,
): DraftWorkout {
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

export function draftFromWorkout(workout: Workout, asNew = false): DraftWorkout {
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

export function bump(value: string, delta: number, min = 0): string {
  const current = value.trim() === "" ? 0 : Number(value);
  const next = Math.max(min, (Number.isFinite(current) ? current : 0) + delta);
  return String(Math.round(next * 10) / 10);
}
