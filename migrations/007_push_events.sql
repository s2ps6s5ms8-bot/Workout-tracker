create table if not exists push_events (
  id text primary key,
  owner text,
  kind text not null,
  status integer,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists push_events_created_idx on push_events (created_at desc);
