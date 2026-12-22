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
  "face pull": "Shoulders",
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
  adduction: "Legs",
  "hip adduction": "Legs",
  "leg adduction": "Legs",
  abduction: "Legs",
  "hip abduction": "Legs",
  "overhead press": "Shoulders",
  "dumbbell shoulder press": "Shoulders",
  "lateral raise": "Shoulders",
  "front raise": "Shoulders",
  "rear delt fly": "Shoulders",
  shrug: "Back",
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
  {
    group: "Core",
    pattern:
      /\b(hanging leg raise|leg raise|crunch|plank|sit ups?|situps?|russian twist|pallof|woodchop|wood chop|core)\b/,
  },
  { group: "Core", pattern: /(^|[^a-z])abs?([^a-z]|$)/ },
  {
    group: "Legs",
    pattern:
      /\b(adduct(?:ion|or)?s?|abduct(?:ion|or)?s?|hip thrust|glutes?|hamstrings?(?: curl)?|quads?|calf|calves|hack squat|pendulum|bulgarian|split squat|step ups?|rdl|romanian deadlift|leg press|leg curl|leg extension|nordic|good mornings?|sissy squat|squats?|lunges?|legs?)\b/,
  },
  {
    group: "Shoulders",
    pattern:
      /\b(upright rows?|face pulls?|lateral raises?|front raises?|overhead press|shoulder press|arnold|ohp|delts?|shoulders?)\b/,
  },
  {
    group: "Back",
    pattern:
      /\b(back extensions?|hyperextensions?|rack pulls?|deadlifts?|pullovers?|pulldowns?|pull ups?|pullups?|chin ups?|chinups?|shrugs?|lats?|rows?|back)\b/,
  },
  {
    group: "Triceps",
    pattern:
      /\b(tricep(?:s)?|pushdowns?|skull ?crushers?|overhead extensions?|tricep extensions?|kickbacks?|close grip|dips?)\b/,
  },
  {
    group: "Chest",
    pattern: /\b(incline press|decline press|chest press|bench|flye?s?|pecs?|chest|push ups?)\b/,
  },
  {
    group: "Biceps",
    pattern:
      /\b(biceps?|preacher|hammer curls?|ez bar curls?|concentration curls?|spider curls?|bayesian|curls?)\b/,
  },
  { group: "Other / Cardio", pattern: /\b(run|walk|bike|cardio|elliptical|swim|treadmill|rowing)\b/ },
];

function keywordKey(name: string): string {
  return normalizeName(name).toLowerCase().replace(/[-_/]/g, " ");
}

export function muscleGroupFor(name: string, kind?: string): MuscleGroup {
  if (kind === "cardio") return "Other / Cardio";
  const key = normalizeName(name).toLowerCase();
  if (LIBRARY_MUSCLES[key]) return LIBRARY_MUSCLES[key];
  const library = findLibraryExercise(name);
  if (library) {
    if (library.group === "Cardio" || library.kind === "cardio") return "Other / Cardio";
    if (library.group === "Arms") {
      return /tricep|pushdown|skull|dip|extension/.test(key) ? "Triceps" : "Biceps";
    }
    if ((MUSCLE_GROUPS as readonly string[]).includes(library.group)) {
      return library.group as MuscleGroup;
    }
  }
  const loose = keywordKey(name);
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(loose)) return rule.group;
  }
  return "Other / Cardio";
}
