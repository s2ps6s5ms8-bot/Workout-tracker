create table if not exists app_secrets (
  name text primary key,
  value text not null
);

create table if not exists push_subscriptions (
  owner text not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  updated_at timestamptz not null default now(),
  primary key (owner, endpoint)
);

create table if not exists rest_pushes (
  owner text primary key,
  fire_at timestamptz not null,
  title text not null,
  body text not null,
  sent_at timestamptz
);

create index if not exists rest_pushes_due_idx on rest_pushes (fire_at) where sent_at is null;
