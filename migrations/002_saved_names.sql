create table saved_exercises (
  id text primary key,
  owner text not null,
  name text not null,
  kind text not null,
  created_at timestamptz not null default now()
);

create unique index saved_exercises_owner_name_idx on saved_exercises (owner, lower(name));

create table saved_titles (
  id text primary key,
  owner text not null,
  title text not null,
  created_at timestamptz not null default now()
);

create unique index saved_titles_owner_title_idx on saved_titles (owner, lower(title));
