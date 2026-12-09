-- Turniri: admin unosi naziv i dane turnira i otvara dostupnost; sudije i pomoćne sudije
-- za svaki dan turnira javljaju da li su dostupni i od kad do kad.

create table public.tournaments (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (length(trim(name)) > 0),
  days              date[] not null check (cardinality(days) > 0),
  availability_open boolean not null default false,
  created_at        timestamptz not null default now()
);

-- Jedan red po osobi i danu. available = false: javio da taj dan nije dostupan.
-- Bez vremena = cijeli dan; from_time bez to_time = od tada do kraja dana; to_time bez from_time = do tada.
create table public.tournament_availability (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  day           date not null,
  available     boolean not null,
  from_time     time,
  to_time       time,
  updated_at    timestamptz not null default now(),
  unique (tournament_id, profile_id, day),
  check (from_time is null or to_time is null or to_time > from_time)
);

create index tournament_availability_tournament on public.tournament_availability (tournament_id);

alter table public.tournaments enable row level security;
alter table public.tournament_availability enable row level security;

create policy "tournaments_read" on public.tournaments for select to authenticated using (true);
create policy "tournaments_admin" on public.tournaments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Vlastita dostupnost + admin (upis ide kroz server, koji provjerava da je dostupnost otvorena)
create policy "tournament_availability_own" on public.tournament_availability for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
