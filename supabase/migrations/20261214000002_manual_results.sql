-- Ručno provjereni rezultati liga saveza za widgete (rezultati i tabela na tuđim portalima): utakmice koje su odigrane,
-- a nisu vođene na FIBA LiveStats i nemaju našu utakmicu (vidi getWidgetData). Svaki rezultat nosi izvor.
-- Ista utakmica na FIBA (isti par ±3 dana) dobija ovaj rezultat; inače se dodaje. Čita samo servisni klijent.

create table public.manual_results (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  home_team_id uuid not null references public.teams (id) on delete cascade,
  away_team_id uuid not null references public.teams (id) on delete cascade,
  starts_at timestamptz not null,
  -- false: poznat samo datum (starts_at je podne tog dana), vrijeme se ne prikazuje
  time_known boolean not null default true,
  home_score integer not null check (home_score >= 0),
  away_score integer not null check (away_score >= 0),
  source text not null,
  created_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

create index manual_results_competition_idx on public.manual_results (competition_id);

alter table public.manual_results enable row level security;

-- A1 liga žene: G-Stars – Zenica 31. 10. (na FIBA LiveStats zakazana, nije vođena)
insert into public.manual_results (competition_id, home_team_id, away_team_id, starts_at, home_score, away_score, source)
select c.id, h.id, a.id, '2026-10-31 17:30:00+00', 66, 51, 'https://ksksarajevo.ba/event/g-stars-zenica-3/'
  from public.competitions c
  join public.teams h on h.competition_id = c.id and h.name = 'ŽKK G-Stars'
  join public.teams a on a.competition_id = c.id and a.name = 'ŽKK Zenica'
 where c.id = '443667aa-44cf-4c3c-9934-5b3d426c8de4';

-- Premijer liga BiH žene: Jedinstvo – Mladi Krajišnik 13. 12. (na FIBA zakazana, nije vođena) i Jumper – Play Off 6. 12. (nema je na FIBA)
insert into public.manual_results (competition_id, home_team_id, away_team_id, starts_at, home_score, away_score, source)
select c.id, h.id, a.id, '2026-12-13 15:00:00+00', 103, 84, 'https://www.sportdc.net/league/6624-prvenstvo-bih/standings; https://www.betexplorer.com/basketball/bosnia-and-herzegovina/prvenstvo-bih-women/results/'
  from public.competitions c
  join public.teams h on h.competition_id = c.id and h.name = 'ŽKK Jedinstvo'
  join public.teams a on a.competition_id = c.id and a.name = 'ŽKK Mladi Krajišnik'
 where c.id = 'f84eda48-7ea2-43c1-a347-824583d160ae';

insert into public.manual_results (competition_id, home_team_id, away_team_id, starts_at, time_known, home_score, away_score, source)
select c.id, h.id, a.id, '2026-12-06 11:00:00+00', false, 81, 63, 'https://www.betexplorer.com/basketball/bosnia-and-herzegovina/prvenstvo-bih-women/results/; https://www.sportdc.net/league/6624-prvenstvo-bih/standings'
  from public.competitions c
  join public.teams h on h.competition_id = c.id and h.name = 'ŽKK Jumper'
  join public.teams a on a.competition_id = c.id and a.name = 'ŽKK Play Off'
 where c.id = 'f84eda48-7ea2-43c1-a347-824583d160ae';
