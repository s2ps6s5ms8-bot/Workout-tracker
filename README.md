# Workout Log

A mobile-first workout tracker for logging sessions, reviewing history, and checking personal bests.

## Features

- Log a workout with title, date, exercises, sets, reps, weight (lbs), optional cardio duration/distance, and notes
- Built-in workout and exercise library, plus type-any-name custom entry that is saved for next time
- Clear weight and reps controls: type a value or tap large −5/+5 and −1/+1 buttons
- Fast gym logging: add or copy sets, reuse recent exercises, and start from a previous workout
- Saved workout splits such as Push/Pull/Legs or a custom plan, with edit, activate, and one-tap start from a day
- Browse, edit, and delete past workouts, with each exercise listed set by set
- Progress overview: workouts this week, total workouts, current streak, and per-exercise bests

## Local development

```bash
npm install
env -u DATABASE_URL npm run dev
```

Workouts are stored in a local PGlite database under `.pglite/`. The published app uses the platform Postgres database declared in `cursor-app.json`.
