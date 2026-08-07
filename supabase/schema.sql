-- VacationPlanner schema
-- Run this in the Supabase dashboard: SQL Editor -> New query -> Run

-- A trip is identified by the short code used in the URL (?trip=ABC123).
create table if not exists trips (
  id          text primary key,
  name        text not null default 'Untitled trip',
  created_at  timestamptz not null default now()
);

-- A user belongs to exactly one trip. No auth yet: a person is just a name.
create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  trip_id     text not null references trips (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now(),
  unique (trip_id, name)
);

-- One row per (user, day) that the user marked as available.
create table if not exists availability (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  day         date not null,
  created_at  timestamptz not null default now(),
  unique (user_id, day)
);

-- Trip options proposed for a trip: shown as the "Suggested trips" list.
create table if not exists suggestions (
  id          uuid primary key default gen_random_uuid(),
  trip_id     text not null references trips (id) on delete cascade,
  title       text not null,
  start_date  date,
  end_date    date,
  price       numeric(10, 2),
  image_url   text,
  created_at  timestamptz not null default now()
);

alter table suggestions add column if not exists description text;

-- Flight or stay links pinned to a suggestion. The price here is typed by hand
-- and is deliberately NOT part of the suggestion's estimated cost.
create table if not exists suggestion_links (
  id             uuid primary key default gen_random_uuid(),
  suggestion_id  uuid not null references suggestions (id) on delete cascade,
  kind           text not null check (kind in ('ticket', 'stay')),
  label          text,
  url            text not null,
  price          numeric(10, 2),
  created_at     timestamptz not null default now()
);

create index if not exists users_trip_id_idx on users (trip_id);
create index if not exists suggestion_links_suggestion_id_idx
  on suggestion_links (suggestion_id);
create index if not exists availability_user_id_idx on availability (user_id);
create index if not exists suggestions_trip_id_idx on suggestions (trip_id);

-- Supabase turns RLS on for new tables, which blocks every read and write from
-- the publishable key until a policy allows it. There is no auth yet, so each
-- table gets one wide-open policy. Replace these before this goes public.
alter table trips enable row level security;
alter table users enable row level security;
alter table availability enable row level security;
alter table suggestions enable row level security;
alter table suggestion_links enable row level security;

drop policy if exists "public access" on trips;
drop policy if exists "public access" on users;
drop policy if exists "public access" on availability;
drop policy if exists "public access" on suggestions;
drop policy if exists "public access" on suggestion_links;

create policy "public access" on trips
  for all to anon using (true) with check (true);
create policy "public access" on users
  for all to anon using (true) with check (true);
create policy "public access" on availability
  for all to anon using (true) with check (true);
create policy "public access" on suggestions
  for all to anon using (true) with check (true);
create policy "public access" on suggestion_links
  for all to anon using (true) with check (true);
