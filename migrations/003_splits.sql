create table splits (
  id text primary key,
  owner text not null,
  name text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index splits_owner_idx on splits (owner, updated_at desc);

create table split_days (
  id text primary key,
  split_id text not null references splits (id) on delete cascade,
  owner text not null,
  name text not null,
  sort_order integer not null
);

create index split_days_split_idx on split_days (split_id, sort_order);

create table split_exercises (
  id text primary key,
  day_id text not null references split_days (id) on delete cascade,
  owner text not null,
  name text not null,
  kind text not null,
  sort_order integer not null
);

create index split_exercises_day_idx on split_exercises (day_id, sort_order);

create table split_sets (
  id text primary key,
  exercise_id text not null references split_exercises (id) on delete cascade,
  owner text not null,
  sort_order integer not null,
  reps integer,
  weight_lbs numeric,
  duration_seconds integer,
  distance_miles numeric
);

create index split_sets_exercise_idx on split_sets (exercise_id, sort_order);
