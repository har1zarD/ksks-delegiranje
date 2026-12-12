-- Juniori br. 11 Bosna Spars – BBY 3x3 (12.12. 14:15) igra se u FIBA utakmici 2966649, koja je bila napravljena za odgođenu
-- Bosna Spars – Realway (br. 25). Statističar je zamijenio gosta, ali feed i dalje vraća REALWAY U18.
insert into public.fiba_game_fixes (game_id, away_name, starts_at, note)
values (2966649, 'BBY 3X3 U18', '2026-12-12 13:15:00+00', 'Igra BBY 3x3 (br. 11) umjesto odgođene Realway (br. 25)')
on conflict (game_id) do nothing;

update public.matches set fiba_game_id = null, fiba_swapped = false
 where id = 'e0de6a3c-ad47-48d4-9534-3cf156692672' and fiba_game_id = 2966649;
update public.matches set fiba_game_id = 2966649, fiba_swapped = false
 where id = 'baae45f3-396c-4f9b-a030-210d10cbe55b' and fiba_game_id is null;
update public.fiba_games set away_name = away_name where id = 2966649;
