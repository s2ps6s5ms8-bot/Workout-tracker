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

export const PICKABLE_MUSCLE_GROUPS = [...MUSCLE_GROUPS, "Other / Cardio"] as const;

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

const ALIASES: Record<string, MuscleGroup> = {
  "side delt fly": "Shoulders",
  "side delt flies": "Shoulders",
  "side delt flye": "Shoulders",
  "side delt flyes": "Shoulders",
  "side raise": "Shoulders",
  "side raises": "Shoulders",
  "lat raise": "Shoulders",
  "lat raises": "Shoulders",
  "lateral raises": "Shoulders",
  "db lateral raise": "Shoulders",
  "dumbbell lateral raise": "Shoulders",
  "cable lateral raise": "Shoulders",
  "side lateral": "Shoulders",
  "side laterals": "Shoulders",
  "rear delt flies": "Shoulders",
  "rear delt flye": "Shoulders",
  "rear delt flyes": "Shoulders",
  "reverse fly": "Shoulders",
  "reverse flies": "Shoulders",
  "pec deck": "Chest",
  "pec fly": "Chest",
  "pec flies": "Chest",
  "chest flies": "Chest",
  "machine chest press": "Chest",
  "incline press": "Chest",
  "decline press": "Chest",
  "lat pulldown": "Back",
  "pull down": "Back",
  "pulldown": "Back",
  "chin up": "Back",
  "chin ups": "Back",
  "pull up": "Back",
  "pull ups": "Back",
  "seated row": "Back",
  "cable row": "Back",
  "t bar row": "Back",
  "rdl": "Legs",
  "romanian deadlifts": "Legs",
  "leg press": "Legs",
  "hack squat": "Legs",
  "goblet squat": "Legs",
  "split squat": "Legs",
  "walking lunge": "Legs",
  "hip adductors": "Legs",
  "adductor": "Legs",
  "adductors": "Legs",
  "preacher curl": "Biceps",
  "ez bar curl": "Biceps",
  "cable curl": "Biceps",
  "skullcrushers": "Triceps",
  "skull crushers": "Triceps",
  "tricep extension": "Triceps",
  "triceps extension": "Triceps",
  "single arm extension": "Triceps",
  "single arm extensions": "Triceps",
  "singlearm extension": "Triceps",
  "singlearm extensions": "Triceps",
  "one arm extension": "Triceps",
  "one arm extensions": "Triceps",
  "1 arm extension": "Triceps",
  "1 arm extensions": "Triceps",
  "overhead extension": "Triceps",
  "overhead extensions": "Triceps",
  "cable extension": "Triceps",
  "cable extensions": "Triceps",
  "rope pushdown": "Triceps",
  "ohp": "Shoulders",
  "shoulder press": "Shoulders",
  "arnold press": "Shoulders",
  "sit up": "Core",
  "sit ups": "Core",
  "ab crunch": "Core",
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
      /\b(upright rows?|face pulls?|lateral raises?|lat raises?|side raises?|front raises?|overhead press|shoulder press|arnold|ohp|delts?|shoulders?|side delts?|rear delts?)\b/,
  },
  {
    group: "Back",
    pattern:
      /\b(back extensions?|hyperextensions?|rack pulls?|deadlifts?|pullovers?|pulldowns?|pull ups?|pullups?|chin ups?|chinups?|shrugs?|lats?|rows?|back)\b/,
  },
  {
    group: "Triceps",
    pattern:
      /\b(tricep(?:s)?|pushdowns?|skull ?crushers?|overhead extensions?|tricep extensions?|single arm extensions?|one arm extensions?|1 arm extensions?|cable extensions?|kickbacks?|close grip|dips?)\b/,
  },
  {
    group: "Chest",
    pattern: /\b(incline press|decline press|chest press|bench|pecs?|chest|push ups?|pec deck)\b/,
  },
  {
    group: "Biceps",
    pattern:
      /\b(biceps?|preacher|hammer curls?|ez bar curls?|concentration curls?|spider curls?|bayesian|curls?)\b/,
  },
];

const CARDIO_PATTERN =
  /\b(run|running|walk|walking|bike|biking|cardio|elliptical|swim|swimming|treadmill|rowing|rower|stair|stairs|jump rope)\b/;

const FLY_PATTERN = /\b(flye?s?|flies)\b/;

function keywordKey(name: string): string {
  return normalizeName(name)
    .toLowerCase()
    .replace(/[-_/]/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 0; i < a.length; i += 1) {
    let last = i;
    prev[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const next = a[i] === b[j] ? last : Math.min(last, prev[j], prev[j + 1]) + 1;
      last = prev[j + 1];
      prev[j + 1] = next;
    }
  }
  return prev[b.length];
}

function fuzzyGroup(loose: string): MuscleGroup | null {
  if (loose.length < 4) return null;
  const limit = loose.length <= 6 ? 1 : 2;
  let best: { group: MuscleGroup; distance: number } | null = null;
  const candidates = [
    ...Object.entries(LIBRARY_MUSCLES),
    ...Object.entries(ALIASES),
  ];
  for (const [candidate, group] of candidates) {
    if (candidate[0] !== loose[0]) continue;
    const distance = levenshtein(loose, candidate);
    if (distance === 0 || distance > limit) continue;
    if (!best || distance < best.distance) best = { group, distance };
  }
  return best?.group ?? null;
}

function flyGroup(loose: string): MuscleGroup | null {
  if (!FLY_PATTERN.test(loose)) return null;
  if (/\b(rear|side|delt|lateral|shoulder)\b/.test(loose)) return "Shoulders";
  if (/\b(chest|pec|incline|decline|cable)\b/.test(loose)) return "Chest";
  if (loose === "fly" || loose === "flies" || loose === "flye" || loose === "flyes") return "Chest";
  return null;
}

export function isMuscleGroup(value: string | null | undefined): value is MuscleGroup {
  return value === "Other / Cardio" || (MUSCLE_GROUPS as readonly string[]).includes(value ?? "");
}

const DAY_MUSCLE_RULES: { muscles: MuscleGroup[]; pattern: RegExp }[] = [
  { muscles: ["Chest", "Back"], pattern: /\bchest\b.*\bback\b|\bback\b.*\bchest\b/ },
  { muscles: ["Chest", "Shoulders", "Triceps"], pattern: /\bpush\b/ },
  { muscles: ["Back", "Biceps"], pattern: /\bpull\b/ },
  { muscles: ["Chest", "Back", "Shoulders", "Biceps", "Triceps"], pattern: /\bupper\b/ },
  { muscles: ["Legs"], pattern: /\b(legs?|lower)\b/ },
  { muscles: ["Biceps", "Triceps"], pattern: /\barms?\b/ },
  { muscles: ["Chest"], pattern: /\b(chest|pecs?)\b/ },
  { muscles: ["Back"], pattern: /\bback\b/ },
  { muscles: ["Shoulders"], pattern: /\b(shoulders?|delts?)\b/ },
  { muscles: ["Biceps"], pattern: /\bbiceps?\b/ },
  { muscles: ["Triceps"], pattern: /\btriceps?\b/ },
  { muscles: ["Core"], pattern: /\b(core|abs?)\b/ },
  { muscles: ["Other / Cardio"], pattern: /\bcardio\b/ },
  { muscles: [...MUSCLE_GROUPS], pattern: /\bfull body\b/ },
];

export function musclesForDayName(dayName: string | null | undefined): MuscleGroup[] {
  const loose = keywordKey(dayName ?? "");
  if (!loose) return [];
  for (const rule of DAY_MUSCLE_RULES) {
    if (rule.pattern.test(loose)) return rule.muscles;
  }
  return [];
}

export function muscleChoicesForDay(dayName: string | null | undefined): MuscleGroup[] {
  const dayMuscles = musclesForDayName(dayName);
  return dayMuscles.length > 0 ? dayMuscles : [...PICKABLE_MUSCLE_GROUPS];
}

export function inferredMuscleForDay(
  name: string,
  kind: string | undefined,
  remembered: string | null | undefined,
  dayName: string | null | undefined,
): MuscleGroup | null {
  const known = classifyMuscle(name, kind, null);
  if (known) return classifyMuscle(name, kind, remembered) ?? known;
  const dayMuscles = musclesForDayName(dayName);
  // Unrecognized lifts follow the day they were added to. A remembered group
  // from another day must not pull them off a single-muscle day.
  if (dayMuscles.length === 1) return dayMuscles[0];
  if (isMuscleGroup(remembered) && (dayMuscles.length === 0 || dayMuscles.includes(remembered))) {
    return remembered;
  }
  return null;
}

export function isSingleArmExtension(name: string): boolean {
  const loose = keywordKey(name).replace(/\bsinglearm\b/g, "single arm");
  return /\b(single arm|one arm|1 arm) extensions?\b/.test(loose);
}

function classifyMuscleName(name: string, kind?: string): MuscleGroup | null {
  const key = normalizeName(name).toLowerCase();
  if (!key) return kind === "cardio" ? "Other / Cardio" : null;
  if (LIBRARY_MUSCLES[key]) return LIBRARY_MUSCLES[key];
  const loose = keywordKey(name);
  if (ALIASES[loose]) return ALIASES[loose];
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
  const flies = flyGroup(loose);
  if (flies) return flies;
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(loose)) return rule.group;
  }
  const fuzzy = fuzzyGroup(loose);
  if (fuzzy) return fuzzy;
  if (CARDIO_PATTERN.test(loose)) return "Other / Cardio";
  if (kind === "cardio") return "Other / Cardio";
  return null;
}

export function classifyMuscle(
  name: string,
  kind?: string,
  remembered?: string | null,
): MuscleGroup | null {
  if (isSingleArmExtension(name)) return "Triceps";
  const named = classifyMuscleName(name, kind);
  if (named && named !== "Other / Cardio" && (!isMuscleGroup(remembered) || remembered === "Other / Cardio")) {
    return named;
  }
  if (isMuscleGroup(remembered)) return remembered;
  return named;
}

export function muscleGroupFor(
  name: string,
  kind?: string,
  remembered?: string | null,
  dayName?: string | null,
): MuscleGroup | null {
  return inferredMuscleForDay(name, kind, remembered, dayName) ?? (kind === "cardio" ? "Other / Cardio" : null);
}

export function stampSplitMuscles<T extends { name: string; days: { name: string; exercises: { name: string; kind: string; muscleGroup?: string | null }[] }[] }>(
  split: T,
): T {
  return {
    ...split,
    days: split.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((exercise) => ({
        ...exercise,
        kind: isSingleArmExtension(exercise.name) ? "strength" : exercise.kind,
        muscleGroup:
          stampMuscleGroup(exercise.name, exercise.kind, exercise.muscleGroup, day.name) ??
          exercise.muscleGroup ??
          null,
      })),
    })),
  };
}

export function stampMuscleGroup(
  name: string,
  kind: string | undefined,
  remembered: string | null | undefined,
  dayName: string | null | undefined,
): string | null {
  return inferredMuscleForDay(name, kind, remembered, dayName);
}

export function needsMuscleChoice(
  name: string,
  kind?: string,
  remembered?: string | null,
  dayName?: string | null,
): boolean {
  if (!normalizeName(name)) return false;
  if (classifyMuscle(name, kind, remembered)) return false;
  return musclesForDayName(dayName).length !== 1;
}
