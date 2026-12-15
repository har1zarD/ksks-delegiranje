-- KK MVP, 15.12.2026. (korisnik): ekipe u Pionirima A (Grupa 1), Minibasketu, Unobasketu i Kadetima B (Grupa 2)
-- se od sada zovu "KK MVP Richmond Park". Kadeti A (Grupa 1) i Pioniri B (Grupa 2) ostaju "KK MVP" / "KK MVP B".
-- Utakmice (odigrane i raspored), tabele, bilten i objave čitaju naziv iz teams, pa je dovoljno preimenovati ekipe.

update public.teams set name = 'KK MVP Richmond Park'
 where id in (
   'c6be8cf2-dc07-4953-b56e-7f7b912da728', -- Pioniri — Grupa 1
   'e294240d-3b5e-44e8-9959-533024dde217', -- Minibasket
   'f552e7ad-b6b7-4d81-84ba-37cbfc4d77c0', -- Unobasket
   'e28a82c9-3dfd-412a-a704-013d51179490'  -- Kadeti — Grupa 2 (bila "KK MVP B")
 );

-- Licence: folder kluba s jednom ekipom u takmičenju nosi naziv kluba, osim ako license_folders ima svoj naziv
insert into public.license_folders (competition_id, club_id, name) values
  ('ad3e34d0-8393-46ec-a464-e0db6a898cb9', '5c4e3a7e-71e4-483b-938d-e81d094b8b10', 'KK MVP Richmond Park'),
  ('ecd30198-7ae7-4856-a411-d7bb0c7e35d3', '5c4e3a7e-71e4-483b-938d-e81d094b8b10', 'KK MVP Richmond Park'),
  ('c6b366f8-1d26-4b9d-94fe-bfefd988ca60', '5c4e3a7e-71e4-483b-938d-e81d094b8b10', 'KK MVP Richmond Park'),
  ('efa174a7-1a9a-464c-ad1d-5c8ba0aee67b', '5c4e3a7e-71e4-483b-938d-e81d094b8b10', 'KK MVP Richmond Park')
on conflict (competition_id, club_id) do update set name = excluded.name;

-- FIBA LiveStats: pioniri A su "MVP U14", kadeti B "MVP B". "MVP B" su i pioniri B, pa kadeti idu po utakmici
-- (fiba_game_fixes), a "MVP U14" kroz fiba_team_renames. Aliasi drže isti klub (isti ID igrača, logo, licence).
insert into public.fiba_team_aliases (team_key, club_key) values
  ('mvp richmond park u14', 'mvp'),
  ('mvp richmond park u16', 'mvp b')
on conflict (team_key) do update set club_key = excluded.club_key;

insert into public.fiba_team_renames (team_key, name) values ('mvp u14', 'MVP RICHMOND PARK U14')
on conflict (team_key) do update set name = excluded.name;

insert into public.fiba_game_fixes (game_id, home_name, note) values
  (2952882, 'MVP RICHMOND PARK U16', 'Kadeti B: MVP B → MVP Richmond Park (15.12.2026.)')
on conflict (game_id) do update set home_name = excluded.home_name;
insert into public.fiba_game_fixes (game_id, away_name, note) values
  (2958996, 'MVP RICHMOND PARK U16', 'Kadeti B: MVP B → MVP Richmond Park (15.12.2026.)')
on conflict (game_id) do update set away_name = excluded.away_name;

-- Postojeći redovi (player_id i club_key ostaju isti)
update public.fiba_games set home_name = home_name, away_name = away_name
 where public.fiba_key(home_name) = 'mvp u14' or public.fiba_key(away_name) = 'mvp u14' or id in (2952882, 2958996);
update public.fiba_team_games set team_name = 'MVP RICHMOND PARK U14' where public.fiba_key(team_name) = 'mvp u14';
update public.fiba_player_games set team_name = 'MVP RICHMOND PARK U14' where public.fiba_key(team_name) = 'mvp u14';
update public.fiba_team_games set team_name = 'MVP RICHMOND PARK U16'
 where game_id in (2952882, 2958996) and public.fiba_key(team_name) = 'mvp b';
update public.fiba_player_games set team_name = 'MVP RICHMOND PARK U16'
 where game_id in (2952882, 2958996) and public.fiba_key(team_name) = 'mvp b';
