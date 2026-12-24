-- Realway Kids Liga: subota 26.12.2026. od 09:00 do 16:00, dva terena, na svakom dvije smjene s po jednim sudijom.
-- Po uzoru na Ligu srednjih škola (takmičenje + pomoćni klub), ali svaka smjena je zaseban termin sa satnicom (matches.ends_at).
-- Na produkciji su 24.12. upisana i aktivirana dva termina od 09:00 s po dvoje sudija (stara pravila); dio "Nova pravila" ih
-- prepravlja na mjestu, bez brisanja. Pokreće se kad kod sa satnicom dođe na produkciju.
insert into public.competitions
  (season_id, name, short_name, category, gender, sort, split_nominations,
   referees_default, referee_count_default, commissioner_default, scorer_default, assistant_scorer_default,
   timer_default, assistant_timer_default, shot_clock_default, timer_shot_clock_default, stats_default, digital_default, table_count_default)
select s.id, 'Realway Kids Liga', 'Kids Liga', 'kids liga', 'M', 61, false,
       true, 2, false, false, false,
       false, false, false, false, 0, false, 2
  from public.seasons s
 where s.is_current
   and not exists (select 1 from public.competitions c where c.season_id = s.id and c.name = 'Realway Kids Liga');

insert into public.clubs (name, short_name, city, logo_url)
select 'Realway Kids Liga', 'Kids Liga', 'Sarajevo', (select logo_url from public.clubs where name = 'KK Realway')
 where not exists (select 1 from public.clubs where name = 'Realway Kids Liga');

insert into public.teams (competition_id, club_id, name, sort)
select c.id, cl.id, v.name, v.sort
  from public.competitions c
  join public.seasons s on s.id = c.season_id and s.is_current
  join public.clubs cl on cl.name = 'Realway Kids Liga'
 cross join (values ('Realway Kids Liga', 0), ('Teren 1', 1), ('Teren 2', 2)) as v(name, sort)
 where c.name = 'Realway Kids Liga'
   and not exists (select 1 from public.teams t where t.competition_id = c.id and t.name = v.name);

-- Prva smjena, 09:00–12:00 (na produkciji već postoji, pa se ovdje preskače)
insert into public.matches
  (competition_id, home_team_id, away_team_id, starts_at, ends_at, kind, referee_count, table_count,
   has_referees, has_commissioner, has_scorer, has_assistant_scorer, has_timer, has_shot_clock, stats_count, digital_scoresheet)
select c.id, ht.id, at.id, '2026-12-26 09:00 Europe/Sarajevo', '2026-12-26 12:00 Europe/Sarajevo', 'tournament', 1, 2,
       true, false, false, false, false, false, 0, false
  from public.competitions c
  join public.seasons s on s.id = c.season_id and s.is_current
  join public.teams ht on ht.competition_id = c.id and ht.name = 'Realway Kids Liga'
  join public.teams at on at.competition_id = c.id and at.name in ('Teren 1', 'Teren 2')
 where c.name = 'Realway Kids Liga'
   and not exists (select 1 from public.matches m where m.competition_id = c.id and m.away_team_id = at.id
                      and m.starts_at = '2026-12-26 09:00 Europe/Sarajevo');

-- ───────── Nova pravila ─────────

-- Druga smjena, 12:00–16:00: novi termin po terenu; dvorana i stanje aktiviranja kao na prvoj smjeni
insert into public.matches
  (competition_id, home_team_id, away_team_id, hall_id, starts_at, ends_at, kind, referee_count, table_count,
   has_referees, has_commissioner, has_scorer, has_assistant_scorer, has_timer, has_shot_clock, stats_count, digital_scoresheet, published_at)
select m.competition_id, m.home_team_id, m.away_team_id, m.hall_id, '2026-12-26 12:00 Europe/Sarajevo', '2026-12-26 16:00 Europe/Sarajevo', 'tournament', 1, 2,
       true, false, false, false, false, false, 0, false, m.published_at
  from public.matches m
  join public.competitions c on c.id = m.competition_id and c.name = 'Realway Kids Liga'
 where m.starts_at = '2026-12-26 09:00 Europe/Sarajevo'
   and not exists (select 1 from public.matches n where n.competition_id = m.competition_id and n.away_team_id = m.away_team_id
                      and n.starts_at = '2026-12-26 12:00 Europe/Sarajevo');

-- Sudija druge smjene (2. sudija na starom terminu) prelazi na termin 12:00–16:00 istog terena; nominacija ostaje kakva jeste
update public.assignments a
   set match_id = n.id, position = 'referee_1'
  from public.matches m
  join public.competitions c on c.id = m.competition_id and c.name = 'Realway Kids Liga'
  join public.matches n on n.competition_id = m.competition_id and n.away_team_id = m.away_team_id
                       and n.starts_at = '2026-12-26 12:00 Europe/Sarajevo'
 where a.match_id = m.id
   and a.position = 'referee_2'
   and m.starts_at = '2026-12-26 09:00 Europe/Sarajevo';

-- Prva smjena: satnica do 12:00 i jedan sudija; napomena sa smjenama više ne treba
update public.matches m
   set ends_at = '2026-12-26 12:00 Europe/Sarajevo', referee_count = 1, notes = null
  from public.competitions c
 where c.id = m.competition_id and c.name = 'Realway Kids Liga'
   and m.starts_at = '2026-12-26 09:00 Europe/Sarajevo'
   and not exists (select 1 from public.assignments a where a.match_id = m.id and a.position = 'referee_2');
