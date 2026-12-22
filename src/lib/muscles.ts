import { findLibraryExercise, normalizeName } from "./library";

export const MUSCLE_GROUPS = [
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Core",
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number] | "Other / Cardio";

const LIBRARY_MUSCLES: Record<string, MuscleGroup> = {
  "bench press": "Chest",
  "incline bench press": "Chest",
  "dumbbell press": "Chest",
  "incline dumbbell press": "Chest",
  "chest fly": "Chest",
  "push-up": "Chest",
  "cable crossover": "Chest",
  deadlift: "Back",
  "barbell row": "Back",
  "dumbbell row": "Back",
  "pull-up": "Back",
  "lat pulldown": "Back",
  "seated cable row": "Back",
  "face pull": "Back",
  "back extension": "Back",
  squat: "Legs",
  "front squat": "Legs",
  "leg press": "Legs",
  "romanian deadlift": "Legs",
  lunge: "Legs",
  "bulgarian split squat": "Legs",
  "leg curl": "Legs",
  "leg extension": "Legs",
  "calf raise": "Legs",
  "hip thrust": "Legs",
  "overhead press": "Shoulders",
  "dumbbell shoulder press": "Shoulders",
  "lateral raise": "Shoulders",
  "front raise": "Shoulders",
  "rear delt fly": "Shoulders",
  shrug: "Shoulders",
  "barbell curl": "Biceps",
  "dumbbell curl": "Biceps",
  "hammer curl": "Biceps",
  "tricep pushdown": "Triceps",
  "skull crusher": "Triceps",
  "overhead tricep extension": "Triceps",
  dip: "Triceps",
  plank: "Core",
  crunch: "Core",
  "hanging leg raise": "Core",
  "cable crunch": "Core",
  "russian twist": "Core",
  "farmer carry": "Core",
  "treadmill run": "Other / Cardio",
  "outdoor run": "Other / Cardio",
  walk: "Other / Cardio",
  bike: "Other / Cardio",
  "rowing machine": "Other / Cardio",
  elliptical: "Other / Cardio",
  "stair climber": "Other / Cardio",
  "jump rope": "Other / Cardio",
  swimming: "Other / Cardio",
};

const KEYWORD_RULES: { group: MuscleGroup; pattern: RegExp }[] = [
  { group: "Core", pattern: /\b(leg raise|crunch|plank|core)\b/ },
  { group: "Core", pattern: /(^|[^a-z])abs?([^a-z]|$)/ },
  { group: "Legs", pattern: /\b(leg curl|leg extension|leg press|romanian deadlift|hip thrust|bulgarian)\b/ },
  { group: "Legs", pattern: /\b(squat|lunge|rdl|hamstring|quad|calf|glute|legs?)\b/ },
  { group: "Back", pattern: /\b(back extension|pull-?ups?|chin-?ups?|pulldowns?|deadlift|lat|back)\b/ },
  { group: "Back", pattern: /\brows?\b/ },
  { group: "Chest", pattern: /\b(incline press|bench|flye?s?|pecs?|chest)\b/ },
  { group: "Triceps", pattern: /\b(tricep|pushdown|skull|dip|extension)\b/ },
  { group: "Biceps", pattern: /\b(preacher|bicep|curls?)\b/ },
  { group: "Shoulders", pattern: /\b(rear delts?|shoulder|overhead|ohp|lateral|delts?|shrug)\b/ },
  { group: "Other / Cardio", pattern: /\b(run|walk|bike|cardio|elliptical|swim|treadmill|rowing)\b/ },
];

export function muscleGroupFor(name: string, kind?: string): MuscleGroup {
  const key = normalizeName(name).toLowerCase();
  if (LIBRARY_MUSCLES[key]) return LIBRARY_MUSCLES[key];
  const library = findLibraryExercise(name);
  if (library) {
    if (library.group === "Arms") {
      return /tricep|pushdown|skull|dip|extension/.test(key) ? "Triceps" : "Biceps";
    }
    if (library.group === "Cardio" || library.kind === "cardio") return "Other / Cardio";
    if ((MUSCLE_GROUPS as readonly string[]).includes(library.group)) {
      return library.group as MuscleGroup;
    }
  }
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(key)) return rule.group;
  }
  return kind === "cardio" ? "Other / Cardio" : "Other / Cardio";
}
