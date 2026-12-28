-- Omladinska liga 2026/27: statistika iste ekipe je bila razbijena na više naziva, jer su statističari u prvim kolima
-- na FIBA upisivali različite nazive (Kadeti G2: "REALWAY AKADEMIJA" = Realway Bijeli, "REALWAY B U16" = Realway Plavi).
-- Prava ekipa je iz naše povezane utakmice. Osam povezanih utakmica nije imalo kategoriju, pa nisu ulazile u statistiku.

insert into public.fiba_game_fixes (game_id, home_name, away_name, note) values
  (2952881, 'REALWAY BIJELI', null, 'Kadeti G2: na FIBA "REALWAY AKADEMIJA"'),
  (2958998, null, 'REALWAY BIJELI', 'Kadeti G2: na FIBA "REALWAY AKADEMIJA"'),
  (2952884, 'REALWAY PLAVI', null, 'Kadeti G2: na FIBA "REALWAY B U16"'),
  (2958997, null, 'REALWAY PLAVI', 'Kadeti G2: na FIBA "REALWAY B U16"'),
  (2969208, 'MVP RICHMOND PARK U16', null, 'Kadeti G2: na FIBA "MVP U16"'),
  (2959000, null, 'KOŠ B U16', 'Kadeti G2: na FIBA "KOŠ B"'),
  (2950488, 'BOSNA SPARS U16', null, 'Kadeti G1: na FIBA bez uzrasta'),
  (2950518, null, 'ILIDŽA BLACK', 'Pioniri G2: na FIBA "ILIDZA ORANGE"'),
  (2955047, null, 'ILIDŽA ORANGE U14', 'Pioniri G1: na FIBA bez uzrasta'),
  (2947496, 'FENIKS U14', null, 'Pioniri G1: na FIBA "KK Feniks U14 S"'),
  (2950512, null, 'BOSNA SPARS U14', 'Pioniri G1: na FIBA bez uzrasta'),
  (2952342, 'BOSNA SPARS U14', null, 'Pioniri G1: na FIBA bez uzrasta'),
  (2955051, null, 'BOSNA SPARS U14', 'Pioniri G1: na FIBA bez uzrasta'),
  (2952340, null, 'BOSNA SPARS U18', 'Juniori: na FIBA bez uzrasta'),
  (2958992, null, 'BOSNA SPARS U18', 'Juniori: na FIBA bez uzrasta'),
  (2966649, 'BOSNA SPARS U18', null, 'Juniori: na FIBA bez uzrasta'),
  (2950487, null, 'BBY 3X3 U18', 'Juniori: na FIBA "KK BBY"')
on conflict (game_id) do update set
  home_name = coalesce(excluded.home_name, fiba_game_fixes.home_name),
  away_name = coalesce(excluded.away_name, fiba_game_fixes.away_name),
  note = concat_ws('; ', fiba_game_fixes.note, excluded.note);

-- Kategorija iz naše povezane utakmice
update public.fiba_games g set category = c.category
  from public.matches m
  join public.competitions c on c.id = m.competition_id
 where m.fiba_game_id = g.id
   and g.category is null
   and c.category in ('pioniri', 'kadeti', 'juniori', 'pionirke', 'kadetkinje');

-- Okidač fiba_games_rename upiše naziv; stats_at = null: sync_fiba_stats ponovo preuzme box score pod pravim nazivom
update public.fiba_games set home_name = home_name, stats_at = null
 where id in (2952881, 2958998, 2952884, 2958997, 2969208, 2959000, 2950488, 2950518, 2955047, 2947496, 2950512, 2952342, 2955051, 2952340, 2958992, 2966649, 2950487);
