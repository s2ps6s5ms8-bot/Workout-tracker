import type { ExerciseKind } from "./types";

export type LibraryExercise = {
  name: string;
  kind: ExerciseKind;
  group: string;
};

export const WORKOUT_LIBRARY = [
  "Push Day",
  "Pull Day",
  "Legs",
  "Upper Body",
  "Lower Body",
  "Full Body",
  "Chest",
  "Back",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
  "HIIT",
] as const;

export const EXERCISE_LIBRARY: LibraryExercise[] = [
  { name: "Bench Press", kind: "strength", group: "Chest" },
  { name: "Incline Bench Press", kind: "strength", group: "Chest" },
  { name: "Dumbbell Press", kind: "strength", group: "Chest" },
  { name: "Incline Dumbbell Press", kind: "strength", group: "Chest" },
  { name: "Chest Fly", kind: "strength", group: "Chest" },
  { name: "Push-up", kind: "strength", group: "Chest" },
  { name: "Cable Crossover", kind: "strength", group: "Chest" },
  { name: "Deadlift", kind: "strength", group: "Back" },
  { name: "Barbell Row", kind: "strength", group: "Back" },
  { name: "Dumbbell Row", kind: "strength", group: "Back" },
  { name: "Pull-up", kind: "strength", group: "Back" },
  { name: "Lat Pulldown", kind: "strength", group: "Back" },
  { name: "Seated Cable Row", kind: "strength", group: "Back" },
  { name: "Face Pull", kind: "strength", group: "Shoulders" },
  { name: "Back Extension", kind: "strength", group: "Back" },
  { name: "Squat", kind: "strength", group: "Legs" },
  { name: "Front Squat", kind: "strength", group: "Legs" },
  { name: "Leg Press", kind: "strength", group: "Legs" },
  { name: "Romanian Deadlift", kind: "strength", group: "Legs" },
  { name: "Lunge", kind: "strength", group: "Legs" },
  { name: "Bulgarian Split Squat", kind: "strength", group: "Legs" },
  { name: "Leg Curl", kind: "strength", group: "Legs" },
  { name: "Leg Extension", kind: "strength", group: "Legs" },
  { name: "Calf Raise", kind: "strength", group: "Legs" },
  { name: "Hip Thrust", kind: "strength", group: "Legs" },
  { name: "Overhead Press", kind: "strength", group: "Shoulders" },
  { name: "Dumbbell Shoulder Press", kind: "strength", group: "Shoulders" },
  { name: "Lateral Raise", kind: "strength", group: "Shoulders" },
  { name: "Front Raise", kind: "strength", group: "Shoulders" },
  { name: "Rear Delt Fly", kind: "strength", group: "Shoulders" },
  { name: "Shrug", kind: "strength", group: "Back" },
  { name: "Barbell Curl", kind: "strength", group: "Arms" },
  { name: "Dumbbell Curl", kind: "strength", group: "Arms" },
  { name: "Hammer Curl", kind: "strength", group: "Arms" },
  { name: "Tricep Pushdown", kind: "strength", group: "Arms" },
  { name: "Skull Crusher", kind: "strength", group: "Arms" },
  { name: "Overhead Tricep Extension", kind: "strength", group: "Arms" },
  { name: "Dip", kind: "strength", group: "Arms" },
  { name: "Plank", kind: "strength", group: "Core" },
  { name: "Crunch", kind: "strength", group: "Core" },
  { name: "Hanging Leg Raise", kind: "strength", group: "Core" },
  { name: "Cable Crunch", kind: "strength", group: "Core" },
  { name: "Russian Twist", kind: "strength", group: "Core" },
  { name: "Farmer Carry", kind: "strength", group: "Core" },
  { name: "Treadmill Run", kind: "cardio", group: "Cardio" },
  { name: "Outdoor Run", kind: "cardio", group: "Cardio" },
  { name: "Walk", kind: "cardio", group: "Cardio" },
  { name: "Bike", kind: "cardio", group: "Cardio" },
  { name: "Rowing Machine", kind: "cardio", group: "Cardio" },
  { name: "Elliptical", kind: "cardio", group: "Cardio" },
  { name: "Stair Climber", kind: "cardio", group: "Cardio" },
  { name: "Jump Rope", kind: "cardio", group: "Cardio" },
  { name: "Swimming", kind: "cardio", group: "Cardio" },
];

export const EXERCISE_GROUPS = [
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
] as const;

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function namesMatch(a: string, b: string): boolean {
  return normalizeName(a).toLowerCase() === normalizeName(b).toLowerCase();
}

export function findLibraryExercise(name: string): LibraryExercise | undefined {
  return EXERCISE_LIBRARY.find((exercise) => namesMatch(exercise.name, name));
}

export function isLibraryTitle(title: string): boolean {
  return WORKOUT_LIBRARY.some((item) => namesMatch(item, title));
}

export function isLibraryExercise(name: string): boolean {
  return Boolean(findLibraryExercise(name));
}
