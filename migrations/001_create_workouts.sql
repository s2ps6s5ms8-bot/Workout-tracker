create table workouts (
  id text primary key,
  owner text not null,
  title text not null,
  workout_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workouts_owner_date_idx on workouts (owner, workout_date desc, created_at desc);

create table exercises (
  id text primary key,
  workout_id text not null references workouts (id) on delete cascade,
  owner text not null,
  name text not null,
  kind text not null,
  sort_order integer not null
);

create index exercises_workout_idx on exercises (workout_id, sort_order);
create index exercises_owner_name_idx on exercises (owner, name);

create table workout_sets (
  id text primary key,
  exercise_id text not null references exercises (id) on delete cascade,
  owner text not null,
  sort_order integer not null,
  reps integer,
  weight_lbs numeric,
  duration_seconds integer,
  distance_miles numeric
);

create index workout_sets_exercise_idx on workout_sets (exercise_id, sort_order);
