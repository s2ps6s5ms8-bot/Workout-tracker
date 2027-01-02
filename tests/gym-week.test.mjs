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

const { classifyMuscle, muscleGroupFor, musclesForDayName, inferredMuscleForDay, needsMuscleChoice, isSingleArmExtension } = await import("../src/lib/muscles.ts");
const { draftFromSplitDay, hydrateSplitDay } = await import("../src/app/draft.ts");
const { dateForWeekday } = await import("../src/lib/dates.ts");
const { compareTopSets, activeSplitExerciseNames } = await import("../src/lib/progression.ts");
const { buildWeeklyRecap } = await import("../src/lib/weekly-recap.ts");
const { shouldStartRestTimer } = await import("../src/lib/rest-start.ts");
const { liveSaveAllowed, todayLocalIso } = await import("../src/lib/dates.ts");
const { recapWeekWindow } = await import("../src/lib/weekly-recap.ts");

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
  assert.equal(inferredMuscleForDay("cable thing", "strength", "Back", "Leg"), "Legs");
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

test("single arm extensions classify as Triceps and stay there", () => {
  for (const name of [
    "Single arm extension",
    "Single arm extensions",
    "single-arm extension",
    "single-arm extensions",
    "One arm extension",
  ]) {
    assert.equal(isSingleArmExtension(name), true);
    assert.equal(classifyMuscle(name, "strength"), "Triceps");
    assert.equal(classifyMuscle(name, "cardio", "Other / Cardio"), "Triceps");
    assert.equal(muscleGroupFor(name, "strength", null, "Arms"), "Triceps");
    assert.equal(inferredMuscleForDay(name, "strength", "Other / Cardio", "Arms"), "Triceps");
  }
});

test("extension names stay with the right muscle", () => {
  assert.equal(muscleGroupFor("overhead extension", "strength"), "Triceps");
  assert.equal(muscleGroupFor("cable extension", "strength"), "Triceps");
  assert.equal(muscleGroupFor("cable extensions", "strength"), "Triceps");
  assert.equal(muscleGroupFor("skull crusher", "strength"), "Triceps");
  assert.equal(muscleGroupFor("skull crushers", "strength"), "Triceps");
  assert.equal(muscleGroupFor("leg extension", "strength"), "Legs");
  assert.equal(muscleGroupFor("back extension", "strength"), "Back");
  assert.equal(classifyMuscle("leg extension", "strength", "Other / Cardio"), "Legs");
  assert.equal(classifyMuscle("back extension", "strength", "Other / Cardio"), "Back");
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

test("checks stay on the logged day for every muscle day", () => {
  const muscles = [
    ["Chest", "Bench Press"],
    ["Back", "Barbell Row"],
    ["Leg", "Squat"],
    ["Shoulders", "Overhead Press"],
    ["Biceps", "Barbell Curl"],
    ["Triceps", "Pushdown"],
    ["Core", "Plank"],
  ];
  for (const [dayName, lift] of muscles) {
    const split = {
      id: "split",
      name: "Split",
      isActive: true,
      createdAt: "",
      updatedAt: "",
      days: [
        {
          id: dayName,
          name: dayName,
          weekdays: [2, 5],
          exercises: [
            {
              id: "ex",
              name: lift,
              kind: "strength",
              sets: [{ id: "a", reps: 8, weightLbs: 100, durationSeconds: null, distanceMiles: null }],
            },
          ],
        },
      ],
    };
    const logged = {
      id: "w",
      title: dayName,
      workoutDate: "2026-12-29",
      notes: "",
      createdAt: "",
      updatedAt: "",
      exercises: [
        {
          id: "e",
          name: lift,
          kind: "strength",
          sets: [{ id: "s", reps: 8, weightLbs: 110, durationSeconds: null, distanceMiles: null }],
        },
      ],
    };
    const friday = hydrateSplitDay({
      split,
      dayId: dayName,
      recent: [],
      useLast: true,
      local: null,
      server: logged,
      workouts: [logged],
      sessionDate: dateForWeekday("2026-12-29", 5),
    });
    assert.equal(friday.exercises[0].sets.filter((set) => set.completed).length, 0, dayName);
    assert.equal(friday.exercises[0].sets[0].weightLbs, "110", dayName);
  }
});

test("heavier top set counts as progress even with fewer reps", () => {
  const heavier = compareTopSets(
    "strength",
    { weightLbs: 225, reps: 3, durationSeconds: null, distanceMiles: null },
    { weightLbs: 185, reps: 5, durationSeconds: null, distanceMiles: null },
  );
  assert.equal(heavier?.direction, "progress");
  assert.ok((heavier?.changePct ?? 0) > 0);

  const moreReps = compareTopSets(
    "strength",
    { weightLbs: 160, reps: 9, durationSeconds: null, distanceMiles: null },
    { weightLbs: 160, reps: 8, durationSeconds: null, distanceMiles: null },
  );
  assert.equal(moreReps?.direction, "progress");

  const fewerReps = compareTopSets(
    "strength",
    { weightLbs: 160, reps: 6, durationSeconds: null, distanceMiles: null },
    { weightLbs: 160, reps: 8, durationSeconds: null, distanceMiles: null },
  );
  assert.equal(fewerReps?.direction, "decline");

  const held = compareTopSets(
    "strength",
    { weightLbs: 160, reps: 8, durationSeconds: null, distanceMiles: null },
    { weightLbs: 160, reps: 8, durationSeconds: null, distanceMiles: null },
  );
  assert.equal(held?.direction, "plateau");
  assert.equal(held?.changePct, 0);

  const lighterButStronger = compareTopSets(
    "strength",
    { weightLbs: 135, reps: 12, durationSeconds: null, distanceMiles: null },
    { weightLbs: 155, reps: 5, durationSeconds: null, distanceMiles: null },
  );
  assert.equal(lighterButStronger?.direction, "progress");
});

test("weekly recap lists a held lift and a drop under work on", () => {
  const workouts = [
    workoutOn("2026-12-16", "Chest", "Bench Press", 145, 8),
    workoutOn("2026-12-18", "Arms", "Preacher Curl", 45, 10),
    workoutOn("2026-12-22", "Chest", "Bench Press", 160, 8),
    workoutOn("2026-12-23", "Chest", "Bench Press", 160, 8),
    workoutOn("2026-12-23", "Arms", "Preacher Curl", 40, 10),
  ];
  const recap = buildWeeklyRecap(workouts, null, "2026-12-30");
  assert.equal(recap.ready, true);
  assert.equal(recap.weekStart, "2026-12-21");
  const work = recap.workOn.map((item) => item.text).join(" | ");
  assert.match(work, /Bench Press/);
  assert.match(work, /held/);
  assert.match(work, /Preacher Curl/);
  assert.equal(recap.lifts.find((lift) => lift.name === "Bench Press")?.status, "plateaued");
  assert.equal(recap.lifts.find((lift) => lift.name === "Preacher Curl")?.status, "declining");
  assert.equal(recap.lifts.find((lift) => lift.name === "Bench Press")?.pr, false);
  const tipText = recap.tips.map((tip) => `${tip.lift}: ${tip.text}`).join(" | ");
  assert.match(tipText, /Bench Press/);
  assert.match(tipText, /Preacher Curl/);
  assert.match(tipText, /45/);
});

function splitWith(days) {
  return {
    id: "split",
    name: "Split",
    isActive: true,
    createdAt: "",
    updatedAt: "",
    days: days.map((day, index) => ({
      id: `day-${index}`,
      name: day.name,
      weekdays: day.weekdays ?? [1],
      exercises: day.exercises.map((name, exerciseIndex) => ({
        id: `ex-${index}-${exerciseIndex}`,
        name,
        kind: "strength",
        muscleGroup: day.muscle ?? null,
        sets: [],
      })),
    })),
  };
}

test("weekly recap keeps a tip for every work-on lift", () => {
  const lifts = [
    ["Bench Press", "Chest", 160, 8, 150, 8],
    ["Barbell Row", "Back", 140, 8, 140, 8],
    ["Squat", "Legs", 225, 5, 225, 5],
    ["Overhead Press", "Shoulders", 95, 6, 95, 6],
    ["Barbell Curl", "Arms", 40, 8, 40, 8],
    ["Pushdown", "Arms", 50, 10, 50, 10],
    ["Plank", "Core", 0, 12, 0, 10],
  ];
  const workouts = [];
  for (const [name, title, prevWeight, prevReps, weight, reps] of lifts) {
    workouts.push(workoutOn("2026-12-16", title, name, prevWeight, prevReps));
    workouts.push(workoutOn("2026-12-23", title, name, weight, reps));
  }
  const recap = buildWeeklyRecap(workouts, null, "2026-12-30");
  const workOn = recap.lifts.filter((lift) => lift.status === "declining" || lift.status === "plateaued");
  assert.ok(workOn.length > 6);
  for (const lift of workOn) {
    assert.equal(recap.tips.some((tip) => tip.lift === lift.name), true, lift.name);
  }
  const decliningIndex = recap.tips.findIndex((tip) => tip.lift === "Bench Press");
  const heldIndex = recap.tips.findIndex((tip) => tip.lift === "Barbell Row");
  assert.ok(decliningIndex >= 0 && heldIndex >= 0 && decliningIndex < heldIndex);
});

test("weekly recap marks untrained split muscles without counting them as declining", () => {
  const split = splitWith([
    { name: "Chest", muscle: "Chest", exercises: ["Bench Press"] },
    { name: "Back", muscle: "Back", exercises: ["Barbell Row"] },
  ]);
  const workouts = [
    workoutOn("2026-12-16", "Back", "Barbell Row", 140, 8),
    workoutOn("2026-12-23", "Back", "Barbell Row", 145, 8),
  ];
  const recap = buildWeeklyRecap(workouts, split, "2026-12-30");
  const chest = recap.muscles.find((muscle) => muscle.name === "Chest");
  assert.equal(chest?.status, "none");
  assert.equal(chest?.note, "not trained");
  assert.equal(recap.muscles.some((muscle) => muscle.name === "Legs"), false);
  assert.equal(recap.lifts.some((lift) => lift.status === "declining"), false);
  assert.equal(recap.tips.some((tip) => tip.text === "Chest wasn't trained this week."), true);
});

test("weekly recap hides exercises removed from the active split", () => {
  const workouts = [
    workoutOn("2026-12-16", "Chest", "Bench Press", 160, 8),
    workoutOn("2026-12-16", "Chest", "Push-up", 0, 12),
    workoutOn("2026-12-23", "Chest", "Bench Press", 160, 6),
    workoutOn("2026-12-23", "Chest", "Push-up", 0, 10),
  ];
  const withoutPushup = splitWith([{ name: "Chest", muscle: "Chest", exercises: ["Bench Press"] }]);
  const hidden = buildWeeklyRecap(workouts, withoutPushup, "2026-12-30");
  assert.equal(hidden.lifts.some((lift) => lift.name === "Push-up"), false);
  assert.equal(hidden.tips.some((tip) => tip.lift === "Push-up"), false);
  assert.equal(hidden.lifts.filter((lift) => lift.status === "declining").length, 1);

  const restored = splitWith([{ name: "Chest", muscle: "Chest", exercises: ["Bench Press", "Push-up"] }]);
  const shown = buildWeeklyRecap(workouts, restored, "2026-12-30");
  assert.equal(shown.lifts.some((lift) => lift.name === "Push-up"), true);
  assert.equal(shown.tips.some((tip) => tip.lift === "Push-up"), true);
});

test("working lifts label a weight PR, a rep PR, or the gain", () => {
  const workouts = [
    workoutOn("2026-12-16", "Chest", "Bench Press", 145, 8),
    workoutOn("2026-12-18", "Arms", "Barbell Curl", 40, 8),
    workoutOn("2026-12-22", "Legs", "Squat", 185, 5),
    workoutOn("2026-12-23", "Chest", "Bench Press", 160, 8),
    workoutOn("2026-12-23", "Arms", "Barbell Curl", 40, 10),
    workoutOn("2026-12-24", "Legs", "Squat", 190, 5),
  ];
  const recap = buildWeeklyRecap(workouts, null, "2026-12-30");
  assert.equal(recap.lifts.find((lift) => lift.name === "Bench Press")?.badge, "Weight PR");
  assert.equal(recap.lifts.find((lift) => lift.name === "Barbell Curl")?.badge, "Rep PR");
  assert.equal(recap.lifts.find((lift) => lift.name === "Squat")?.badge, "Weight PR");
});

test("checking the last set does not start rest, earlier sets do", () => {
  const sets = [{ key: "a" }, { key: "b" }, { key: "c" }];
  assert.equal(shouldStartRestTimer(sets, "a"), true);
  assert.equal(shouldStartRestTimer(sets, "b"), true);
  assert.equal(shouldStartRestTimer(sets, "c"), false);
  const added = [...sets, { key: "d" }];
  assert.equal(shouldStartRestTimer(added, "c"), true);
  assert.equal(shouldStartRestTimer(added, "d"), false);
  const removed = sets.slice(0, 2);
  assert.equal(shouldStartRestTimer(removed, "b"), false);
  assert.equal(shouldStartRestTimer([{ key: "only" }], "only"), false);
});

test("resuming after midnight uses the Indianapolis day and blocks a stale live save", () => {
  const beforeMidnight = new Date("2027-01-03T04:59:00.000Z");
  const afterMidnight = new Date("2027-01-03T05:01:00.000Z");
  assert.equal(todayLocalIso(beforeMidnight), "2027-01-02");
  assert.equal(todayLocalIso(afterMidnight), "2027-01-03");
  assert.equal(liveSaveAllowed("2027-01-02", todayLocalIso(afterMidnight)), false);
  assert.equal(liveSaveAllowed("2027-01-03", todayLocalIso(afterMidnight)), true);
});

test("Sunday to Monday moves the weekly recap onto the week that just ended", () => {
  const sunday = recapWeekWindow("2027-01-03");
  const monday = recapWeekWindow("2027-01-04");
  assert.equal(sunday.weekStart, "2026-12-21");
  assert.equal(sunday.weekEnd, "2026-12-27");
  assert.equal(monday.weekStart, "2026-12-28");
  assert.equal(monday.weekEnd, "2027-01-03");
  const workouts = [
    workoutOn("2026-12-22", "Chest", "Bench Press", 160, 8),
    workoutOn("2026-12-29", "Chest", "Bench Press", 165, 8),
  ];
  const before = buildWeeklyRecap(workouts, null, "2027-01-03");
  const after = buildWeeklyRecap(workouts, null, "2027-01-04");
  assert.equal(before.weekStart, "2026-12-21");
  assert.equal(after.weekStart, "2026-12-28");
  assert.equal(after.ready, true);
});

test("removing a split exercise drops it from current progress names", () => {
  const split = {
    days: [{ exercises: [{ name: "Bench Press" }, { name: "Squat" }] }],
  };
  const names = activeSplitExerciseNames(split);
  assert.equal(names?.has("bench press"), true);
  assert.equal(names?.has("preacher curl"), false);
});

function workoutOn(date, title, name, weightLbs, reps) {
  return {
    id: `${date}-${name}`,
    title,
    workoutDate: date,
    notes: "",
    createdAt: `${date}T12:00:00.000Z`,
    updatedAt: `${date}T12:00:00.000Z`,
    exercises: [
      {
        id: `${date}-${name}-ex`,
        name,
        kind: "strength",
        muscleGroup: null,
        sets: [{ id: `${date}-${name}-set`, reps, weightLbs, durationSeconds: null, distanceMiles: null }],
      },
    ],
  };
}
