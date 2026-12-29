import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@/")) {
          return nextResolve(new URL("./src/" + specifier.slice(2) + ".ts", "file:///workspace/").href, context);
        }
        if ((specifier.startsWith("./") || specifier.startsWith("../")) && !specifier.endsWith(".ts") && !specifier.endsWith(".js") && !specifier.endsWith(".mjs")) {
          try {
            return await nextResolve(specifier + ".ts", context);
          } catch {
            return nextResolve(specifier, context);
          }
        }
        return nextResolve(specifier, context);
      }
    `),
  pathToFileURL("./"),
);

const { classifyMuscle, muscleGroupFor, musclesForDayName, inferredMuscleForDay, needsMuscleChoice } = await import("../src/lib/muscles.ts");
const { draftFromSplitDay, hydrateSplitDay } = await import("../src/app/draft.ts");
const { dateForWeekday } = await import("../src/lib/dates.ts");

test("side delt flies classify as Shoulders, not Cardio", () => {
  assert.equal(classifyMuscle("side delt flies", "strength"), "Shoulders");
  assert.equal(muscleGroupFor("side delt flies", "strength"), "Shoulders");
});

test("unrecognized strength names do not fall into Cardio or Other", () => {
  assert.equal(classifyMuscle("mystery gym move", "strength"), null);
  assert.equal(muscleGroupFor("mystery gym move", "strength"), null);
});

test("unrecognized split exercises inherit a single-muscle day", () => {
  assert.deepEqual(musclesForDayName("Chest"), ["Chest"]);
  assert.deepEqual(musclesForDayName("Leg"), ["Legs"]);
  assert.equal(inferredMuscleForDay("cable thing", "strength", null, "Chest"), "Chest");
  assert.equal(inferredMuscleForDay("cable thing", "strength", null, "Leg"), "Legs");
  assert.equal(needsMuscleChoice("cable thing", "strength", null, "Chest"), false);
});

test("multi-muscle days ask only for that day's muscles", () => {
  assert.deepEqual(musclesForDayName("Chest & Back"), ["Chest", "Back"]);
  assert.equal(needsMuscleChoice("cable thing", "strength", null, "Chest & Back"), true);
  assert.equal(inferredMuscleForDay("cable thing", "strength", "Back", "Chest & Back"), "Back");
});

test("days with no muscle fall back to the full pick, never Other", () => {
  assert.deepEqual(musclesForDayName("Day 1"), []);
  assert.equal(needsMuscleChoice("cable thing", "strength", null, "Day 1"), true);
  assert.equal(muscleGroupFor("cable thing", "strength", null, "Day 1"), null);
});

test("adduction stays under Legs", () => {
  assert.equal(muscleGroupFor("Adduction", "strength"), "Legs");
  assert.equal(muscleGroupFor("hip adduction", "strength"), "Legs");
});

test("fuzzy and alias matching catches common gym names", () => {
  assert.equal(muscleGroupFor("laterl raise", "strength"), "Shoulders");
  assert.equal(muscleGroupFor("pec deck", "strength"), "Chest");
  assert.equal(muscleGroupFor("rdl", "strength"), "Legs");
});

test("Log uses the latest saved weight and reps for each set", () => {
  const split = {
    id: "split",
    name: "Split",
    isActive: true,
    createdAt: "",
    updatedAt: "",
    days: [
      {
        id: "day",
        name: "Leg",
        weekdays: [3],
        exercises: [
          {
            id: "ex",
            name: "Squat",
            kind: "strength",
            sets: [
              { id: "a", reps: 5, weightLbs: 185, durationSeconds: null, distanceMiles: null },
              { id: "b", reps: 5, weightLbs: 185, durationSeconds: null, distanceMiles: null },
            ],
          },
        ],
      },
    ],
  };
  const workouts = [
    {
      id: "w1",
      title: "Leg",
      workoutDate: "2026-12-22",
      notes: "",
      createdAt: "",
      updatedAt: "",
      exercises: [
        {
          id: "e1",
          name: "Squat",
          kind: "strength",
          sets: [
            { id: "s1", reps: 6, weightLbs: 235, durationSeconds: null, distanceMiles: null },
            { id: "s2", reps: 4, weightLbs: 245, durationSeconds: null, distanceMiles: null },
          ],
        },
      ],
    },
  ];
  const draft = draftFromSplitDay(split, "day", [], true, workouts);
  assert.equal(draft.exercises[0].sets[0].weightLbs, "235");
  assert.equal(draft.exercises[0].sets[0].reps, "6");
  assert.equal(draft.exercises[0].sets[1].weightLbs, "245");
  assert.equal(draft.exercises[0].sets[1].reps, "4");
  assert.equal(draft.exercises[0].sets[0].completed, undefined);
});

test("checks from one split day do not mark another day done", () => {
  const split = {
    id: "split",
    name: "Split",
    isActive: true,
    createdAt: "",
    updatedAt: "",
    days: [
      {
        id: "a",
        name: "Push A",
        weekdays: [],
        exercises: [
          {
            id: "ex-a",
            name: "Bench Press",
            kind: "strength",
            sets: [{ id: "a1", reps: 8, weightLbs: 135, durationSeconds: null, distanceMiles: null }],
          },
        ],
      },
      {
        id: "b",
        name: "Push B",
        weekdays: [],
        exercises: [
          {
            id: "ex-b",
            name: "Bench Press",
            kind: "strength",
            sets: [{ id: "b1", reps: 8, weightLbs: 135, durationSeconds: null, distanceMiles: null }],
          },
        ],
      },
    ],
  };
  const server = {
    id: "w",
    title: "Push A",
    workoutDate: "2026-12-29",
    notes: "",
    createdAt: "",
    updatedAt: "",
    exercises: [
      {
        id: "e",
        name: "Bench Press",
        kind: "strength",
        sets: [{ id: "s", reps: 8, weightLbs: 155, durationSeconds: null, distanceMiles: null }],
      },
    ],
  };
  const otherDay = hydrateSplitDay({
    split,
    dayId: "b",
    recent: [],
    useLast: true,
    local: null,
    server,
    workouts: [server],
    sessionDate: "2026-12-29",
  });
  assert.equal(otherDay.title, "Push B");
  assert.equal(Boolean(otherDay.exercises[0].sets[0].completed), false);
  assert.equal(otherDay.exercises[0].sets[0].weightLbs, "155");
});

test("Friday's view of the same leg day does not inherit today's checks", () => {
  assert.equal(dateForWeekday("2026-12-29", 5), "2027-01-01");
  const split = {
    id: "split",
    name: "Split",
    isActive: true,
    createdAt: "",
    updatedAt: "",
    days: [
      {
        id: "leg",
        name: "Leg",
        weekdays: [2, 5],
        exercises: [
          {
            id: "ex",
            name: "Squat",
            kind: "strength",
            sets: [
              { id: "a", reps: 5, weightLbs: 185, durationSeconds: null, distanceMiles: null },
              { id: "b", reps: 5, weightLbs: 185, durationSeconds: null, distanceMiles: null },
              { id: "c", reps: 5, weightLbs: 185, durationSeconds: null, distanceMiles: null },
            ],
          },
        ],
      },
    ],
  };
  const todayWorkout = {
    id: "w",
    title: "Leg",
    workoutDate: "2026-12-29",
    notes: "",
    createdAt: "",
    updatedAt: "",
    exercises: [
      {
        id: "e",
        name: "Squat",
        kind: "strength",
        sets: [{ id: "s", reps: 5, weightLbs: 225, durationSeconds: null, distanceMiles: null }],
      },
    ],
  };
  const friday = hydrateSplitDay({
    split,
    dayId: "leg",
    recent: [],
    useLast: true,
    local: null,
    server: todayWorkout,
    workouts: [todayWorkout],
    sessionDate: dateForWeekday("2026-12-29", 5),
  });
  assert.equal(friday.exercises[0].sets.filter((set) => set.completed).length, 0);
  assert.equal(friday.exercises[0].sets[0].weightLbs, "225");
  assert.equal(friday.exercises[0].sets[0].reps, "5");
});
