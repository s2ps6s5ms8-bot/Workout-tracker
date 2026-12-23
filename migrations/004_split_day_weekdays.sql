alter table split_days
  add column if not exists weekdays integer[] not null default '{}';
