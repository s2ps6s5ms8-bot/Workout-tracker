alter table saved_exercises
  add column if not exists muscle_group text;

alter table exercises
  add column if not exists muscle_group text;

alter table split_exercises
  add column if not exists muscle_group text;
