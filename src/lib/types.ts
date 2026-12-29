export type ExerciseKind = "strength" | "cardio";

export type SetInput = {
  reps: number | null;
  weightLbs: number | null;
  durationSeconds: number | null;
  distanceMiles: number | null;
};

export type ExerciseInput = {
  name: string;
  kind: ExerciseKind;
  muscleGroup?: string | null;
  sets: SetInput[];
};

export type WorkoutInput = {
  title: string;
  workoutDate: string;
  notes: string;
  exercises: ExerciseInput[];
};

export type WorkoutSet = SetInput & { id: string };

export type WorkoutExercise = {
  id: string;
  name: string;
  kind: ExerciseKind;
  muscleGroup?: string | null;
  sets: WorkoutSet[];
};

export type Workout = {
  id: string;
  title: string;
  workoutDate: string;
  notes: string;
  exercises: WorkoutExercise[];
  createdAt: string;
  updatedAt: string;
};

export type RecentExercise = {
  name: string;
  kind: ExerciseKind;
  lastSet: SetInput;
};

export type LibraryExerciseOption = {
  name: string;
  kind: ExerciseKind;
  group: string;
};

export type SavedExerciseOption = {
  name: string;
  kind: ExerciseKind;
  muscleGroup?: string | null;
};

export type LibraryPayload = {
  workoutTitles: string[];
  exercises: LibraryExerciseOption[];
  savedExercises: SavedExerciseOption[];
  savedTitles: string[];
  recent: RecentExercise[];
};

export type ProgressStatus = "progressing" | "plateaued" | "declining" | "baseline" | "none";

export type ExerciseProgress = {
  name: string;
  kind: ExerciseKind;
  muscleGroup: string;
  sessions: number;
  bestWeightLbs: number | null;
  bestReps: number | null;
  bestDurationSeconds: number | null;
  bestDistanceMiles: number | null;
  lastDate: string;
  changePct: number | null;
  status: ProgressStatus;
  history: { date: string; value: number }[];
};

export type MuscleGroupProgress = {
  name: string;
  changePct: number | null;
  status: ProgressStatus;
  exercises: ExerciseProgress[];
};

export type WeeklyRecapMuscle = {
  name: string;
  note: string;
};

export type WeeklyRecap = {
  ready: boolean;
  weekStart: string | null;
  weekEnd: string | null;
  weekLabel: string | null;
  headline: string;
  windowNote: string | null;
  overall: string;
  comparisonNote: string | null;
  keepDoing: string[];
  workOn: string[];
  records: string[];
  muscles: WeeklyRecapMuscle[];
};

export type ProgressSummary = {
  workoutsThisWeek: number;
  totalWorkouts: number;
  currentStreak: number;
  exercises: ExerciseProgress[];
  muscleGroups: MuscleGroupProgress[];
  weeklyRecap: WeeklyRecap;
};

export type SplitDayInput = {
  name: string;
  weekdays?: number[];
  exercises: ExerciseInput[];
};

export type SplitInput = {
  name: string;
  days: SplitDayInput[];
};

export type SplitSet = SetInput & { id: string };

export type SplitExercise = {
  id: string;
  name: string;
  kind: ExerciseKind;
  muscleGroup?: string | null;
  sets: SplitSet[];
};

export type SplitDay = {
  id: string;
  name: string;
  weekdays: number[];
  exercises: SplitExercise[];
};

export type Split = {
  id: string;
  name: string;
  isActive: boolean;
  days: SplitDay[];
  createdAt: string;
  updatedAt: string;
};
