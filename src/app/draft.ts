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
  muscleGroup?: string | null;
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
    muscleGroup: null,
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

export function latestLoggedSets(workouts: Workout[], name: string): Workout["exercises"][number] | undefined {
  for (const workout of workouts) {
    const match = workout.exercises.find((exercise) => namesMatch(exercise.name, name));
    if (match && match.sets.length > 0) return match;
  }
  return undefined;
}

function loggedValue(
  logged: { reps: number | null; weightLbs: number | null; durationSeconds: number | null; distanceMiles: number | null } | undefined,
  fallback: SetInput,
  index: number,
  sets: { reps: number | null; weightLbs: number | null; durationSeconds: number | null; distanceMiles: number | null }[],
) {
  return sets[index] ?? logged ?? fallback;
}

export function draftFromSplitDay(
  split: Split,
  dayId: string,
  recent: RecentExercise[],
  useLast: boolean,
  workouts: Workout[] = [],
): DraftWorkout {
  const day = split.days.find((item) => item.id === dayId) ?? split.days[0];
  return {
    title: day?.name ?? split.name,
    workoutDate: todayLocalIso(),
    notes: "",
    exercises: (day?.exercises ?? []).map((exercise) => {
      const latest = useLast ? latestLoggedSets(workouts, exercise.name) : undefined;
      const previous = useLast ? lastSetFromRecent(recent, exercise.name) : undefined;
      return {
        key: uid(),
        name: exercise.name,
        kind: latest?.kind ?? exercise.kind,
        muscleGroup: latest?.muscleGroup ?? exercise.muscleGroup ?? null,
        libraryOpen: false,
        libraryQuery: "",
        sets: exercise.sets.map((set, index) => {
          const logged = latest
            ? loggedValue(latest.sets[latest.sets.length - 1], set, index, latest.sets)
            : previous?.lastSet;
          return emptySet({
            reps:
              logged?.reps !== null && logged?.reps !== undefined
                ? String(logged.reps)
                : set.reps === null
                  ? ""
                  : String(set.reps),
            weightLbs:
              logged?.weightLbs !== null && logged?.weightLbs !== undefined
                ? String(logged.weightLbs)
                : set.weightLbs === null
                  ? ""
                  : String(set.weightLbs),
            durationMin:
              logged?.durationSeconds !== null && logged?.durationSeconds !== undefined
                ? String(Math.round((logged.durationSeconds / 60) * 10) / 10)
                : set.durationSeconds === null
                  ? ""
                  : String(Math.round((set.durationSeconds / 60) * 10) / 10),
            distanceMiles:
              logged?.distanceMiles !== null && logged?.distanceMiles !== undefined
                ? String(logged.distanceMiles)
                : set.distanceMiles === null
                  ? ""
                  : String(set.distanceMiles),
          });
        }),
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
  workouts?: Workout[];
  sessionDate?: string;
}): DraftWorkout {
  const day = options.split.days.find((item) => item.id === options.dayId) ?? options.split.days[0];
  const localMatchesDay =
    options.local &&
    day &&
    namesMatch(options.local.title, day.name) &&
    (!options.sessionDate || options.local.workoutDate === options.sessionDate);
  const base = localMatchesDay
    ? options.local!
    : draftFromSplitDay(
        options.split,
        options.dayId,
        options.recent,
        options.useLast,
        options.workouts ?? [],
      );
  const serverMatchesDay =
    options.server &&
    day &&
    namesMatch(options.server.title, day.name) &&
    (!options.sessionDate || options.server.workoutDate === options.sessionDate);
  if (!options.server || !serverMatchesDay) {
    return {
      ...base,
      exercises: base.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => ({ ...set, completed: Boolean(localMatchesDay && set.completed) })),
      })),
    };
  }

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
      muscleGroup: exercise.muscleGroup ?? null,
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
