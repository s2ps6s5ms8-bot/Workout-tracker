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

function setFromSaved(set: {
  reps: number | null;
  weightLbs: number | null;
  durationSeconds: number | null;
  distanceMiles: number | null;
}, completed: boolean): DraftSet {
  return {
    ...emptySet({
      reps: set.reps === null ? "" : String(set.reps),
      weightLbs: set.weightLbs === null ? "" : String(set.weightLbs),
      durationMin:
        set.durationSeconds === null ? "" : String(Math.round((set.durationSeconds / 60) * 10) / 10),
      distanceMiles: set.distanceMiles === null ? "" : String(set.distanceMiles),
    }),
    completed,
  };
}

function sessionTime(workout: Workout): string {
  return `${workout.updatedAt}|${workout.createdAt}`;
}

export function latestDayWorkout(workouts: Workout[]): Workout | null {
  if (workouts.length === 0) return null;
  return [...workouts].sort((a, b) => sessionTime(b).localeCompare(sessionTime(a)))[0] ?? null;
}

export function mergeDayWorkouts(workouts: Workout[]): Workout | null {
  if (workouts.length === 0) return null;
  const ordered = [...workouts].sort((a, b) => sessionTime(a).localeCompare(sessionTime(b)));
  const latest = ordered[ordered.length - 1];
  const exercises: Workout["exercises"] = [];
  const indexByName = new Map<string, number>();

  for (const workout of ordered) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.trim().toLowerCase();
      const existingIndex = indexByName.get(key);
      if (existingIndex === undefined) {
        indexByName.set(key, exercises.length);
        exercises.push({
          ...exercise,
          sets: exercise.sets.map((set) => ({ ...set })),
        });
        continue;
      }
      const current = exercises[existingIndex];
      const sets = [...current.sets];
      exercise.sets.forEach((set, setIndex) => {
        sets[setIndex] = { ...set };
      });
      exercises[existingIndex] = {
        ...current,
        name: exercise.name,
        kind: exercise.kind,
        sets,
      };
    }
  }

  const notes =
    [...ordered].reverse().find((workout) => workout.notes.trim() !== "")?.notes ?? latest.notes;

  return {
    ...latest,
    notes,
    exercises,
  };
}

export function hydrateSplitDay(options: {
  split: Split;
  dayId: string;
  recent: RecentExercise[];
  useLast: boolean;
  local: DraftWorkout | null;
  server: Workout | null;
}): DraftWorkout {
  const base =
    options.local ??
    draftFromSplitDay(options.split, options.dayId, options.recent, options.useLast);
  if (!options.server) return base;

  const serverByName = new Map(
    options.server.exercises.map((exercise) => [exercise.name.trim().toLowerCase(), exercise]),
  );

  return {
    ...base,
    title: base.title || options.server.title,
    workoutDate: base.workoutDate || options.server.workoutDate,
    notes: base.notes || options.server.notes,
    exercises: base.exercises.map((exercise) => {
      const saved = serverByName.get(exercise.name.trim().toLowerCase());
      if (!saved) return exercise;
      const sets = exercise.sets.map((set, index) => {
        const serverSet = saved.sets[index];
        if (!serverSet) return set;
        if (set.completed) return set;
        return {
          ...setFromSaved(serverSet, true),
          key: set.key,
        };
      });
      for (let index = exercise.sets.length; index < saved.sets.length; index += 1) {
        sets.push(setFromSaved(saved.sets[index], true));
      }
      return { ...exercise, sets };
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
