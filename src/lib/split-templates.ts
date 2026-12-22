import type { ExerciseInput, SplitInput } from "./types";

function strength(name: string, sets: number, reps: number, weightLbs: number | null = null): ExerciseInput {
  return {
    name,
    kind: "strength",
    sets: Array.from({ length: sets }, () => ({
      reps,
      weightLbs,
      durationSeconds: null,
      distanceMiles: null,
    })),
  };
}

export const SPLIT_TEMPLATES: { id: string; label: string; split: SplitInput }[] = [
  {
    id: "ppl",
    label: "Push / Pull / Legs",
    split: {
      name: "Push / Pull / Legs",
      days: [
        {
          name: "Push",
          exercises: [
            strength("Bench Press", 3, 8),
            strength("Overhead Press", 3, 8),
            strength("Incline Dumbbell Press", 3, 10),
            strength("Lateral Raise", 3, 12),
            strength("Tricep Pushdown", 3, 12),
          ],
        },
        {
          name: "Pull",
          exercises: [
            strength("Deadlift", 3, 5),
            strength("Pull-up", 3, 8),
            strength("Barbell Row", 3, 8),
            strength("Face Pull", 3, 12),
            strength("Barbell Curl", 3, 10),
          ],
        },
        {
          name: "Legs",
          exercises: [
            strength("Squat", 3, 6),
            strength("Romanian Deadlift", 3, 8),
            strength("Leg Press", 3, 10),
            strength("Leg Curl", 3, 12),
            strength("Calf Raise", 3, 12),
          ],
        },
      ],
    },
  },
  {
    id: "upper-lower",
    label: "Upper / Lower",
    split: {
      name: "Upper / Lower",
      days: [
        {
          name: "Upper",
          exercises: [
            strength("Bench Press", 3, 8),
            strength("Barbell Row", 3, 8),
            strength("Overhead Press", 3, 8),
            strength("Lat Pulldown", 3, 10),
            strength("Dumbbell Curl", 3, 10),
          ],
        },
        {
          name: "Lower",
          exercises: [
            strength("Squat", 3, 6),
            strength("Romanian Deadlift", 3, 8),
            strength("Lunge", 3, 10),
            strength("Leg Curl", 3, 12),
            strength("Calf Raise", 3, 12),
          ],
        },
      ],
    },
  },
  {
    id: "full-body",
    label: "Full Body",
    split: {
      name: "Full Body",
      days: [
        {
          name: "Full Body",
          exercises: [
            strength("Squat", 3, 6),
            strength("Bench Press", 3, 8),
            strength("Barbell Row", 3, 8),
            strength("Overhead Press", 3, 8),
            strength("Plank", 3, 1),
          ],
        },
      ],
    },
  },
];

export function blankSplit(): SplitInput {
  return {
    name: "",
    days: [
      {
        name: "Day 1",
        exercises: [strength("Bench Press", 3, 8)],
      },
    ],
  };
}
