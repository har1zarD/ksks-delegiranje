-- FIBA omladinska liga, 12.12.2026.:
-- 1) Statističar je za Realway Bijeli – Realway Akademija (Pioniri G2, br. 29, 12.12. 10:30) otvorio sutrašnju FIBA utakmicu
--    Realway Bijeli – Realway Plavi (2966635). Po sastavu igra Akademija. Veza je prebačena na br. 29, a fiba_game_fixes
--    drži prave ekipe i termin, jer feed i box score inače vraćaju ono što piše na FIBA.
-- 2) Utakmica s pomjerenim terminom (npr. GEN – Igman Richmond Park, juniori br. 26: 12.12. → 16.12.) povezuje se kad se
--    otvori i ako na FIBA ostane stari datum.

create table if not exists public.fiba_game_fixes (
  game_id bigint primary key,
  home_name text,
  away_name text,
  starts_at timestamptz,
  note text
);
alter table public.fiba_game_fixes enable row level security;

create or replace function public.fiba_games_rename()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  f public.fiba_game_fixes;
begin
  select * into f from public.fiba_game_fixes where game_id = new.id;
  new.home_name := coalesce(f.home_name, public.fiba_team_rename(new.home_name));
  new.away_name := coalesce(f.away_name, public.fiba_team_rename(new.away_name));
  new.starts_at := coalesce(f.starts_at, new.starts_at);
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.fiba_store_box_score(game bigint, d jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s int;
  t jsonb;
  pl jsonb;
begin
  -- Pogrešno otvorena FIBA utakmica: ekipe iz fiba_game_fixes (utiču i na ID igrača i na licence)
  select case when f.home_name is null then d else jsonb_set(d, '{tm,1,name}', to_jsonb(f.home_name)) end into d
    from (select (select home_name from public.fiba_game_fixes where game_id = game) as home_name) f;
  select case when f.away_name is null then d else jsonb_set(d, '{tm,2,name}', to_jsonb(f.away_name)) end into d
    from (select (select away_name from public.fiba_game_fixes where game_id = game) as away_name) f;

  delete from public.fiba_player_games where game_id = game;
  delete from public.fiba_team_games where game_id = game;
  for s in 1 .. 2 loop
    t := d -> 'tm' -> s::text;
    if t is null then continue; end if;
    insert into public.fiba_team_games (
      game_id, side, team_name, club_key, coach, score, periods,
      pts, fgm, fga, tpm, tpa, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, eff,
      paint, fast_break, second_chance, from_turnovers, bench, biggest_lead, biggest_run, lead_changes, times_tied
    ) values (
      game, s, t ->> 'name', public.fiba_club_key(t ->> 'name'), nullif(t ->> 'coach', ''), coalesce((t ->> 'score')::smallint, 0), public.fiba_periods(d, s),
      coalesce((t ->> 'tot_sPoints')::smallint, 0), coalesce((t ->> 'tot_sFieldGoalsMade')::smallint, 0), coalesce((t ->> 'tot_sFieldGoalsAttempted')::smallint, 0),
      coalesce((t ->> 'tot_sThreePointersMade')::smallint, 0), coalesce((t ->> 'tot_sThreePointersAttempted')::smallint, 0),
      coalesce((t ->> 'tot_sFreeThrowsMade')::smallint, 0), coalesce((t ->> 'tot_sFreeThrowsAttempted')::smallint, 0),
      coalesce((t ->> 'tot_sReboundsOffensive')::smallint, 0), coalesce((t ->> 'tot_sReboundsDefensive')::smallint, 0), coalesce((t ->> 'tot_sReboundsTotal')::smallint, 0),
      coalesce((t ->> 'tot_sAssists')::smallint, 0), coalesce((t ->> 'tot_sSteals')::smallint, 0), coalesce((t ->> 'tot_sBlocks')::smallint, 0),
      coalesce((t ->> 'tot_sTurnovers')::smallint, 0), coalesce((t ->> 'tot_sFoulsPersonal')::smallint, 0), coalesce((t ->> 'tot_eff_1')::smallint, 0),
      (t ->> 'tot_sPointsInThePaint')::smallint, (t ->> 'tot_sPointsFastBreak')::smallint, (t ->> 'tot_sPointsSecondChance')::smallint,
      (t ->> 'tot_sPointsFromTurnovers')::smallint, (t ->> 'tot_sBenchPoints')::smallint, (t ->> 'tot_sBiggestLead')::smallint,
      (t ->> 'tot_sBiggestScoringRun')::smallint, (t ->> 'tot_sLeadChanges')::smallint, (t ->> 'tot_sTimesScoresLevel')::smallint
    );
    for pl in select value from jsonb_each(coalesce(t -> 'pl', '{}'::jsonb)) loop
      insert into public.fiba_player_games (
        game_id, side, player_id, team_name, first_name, family_name, number, position, starter, captain, seconds,
        pts, fgm, fga, tpm, tpa, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, fd, plus_minus, eff
      ) values (
        game, s, public.fiba_player_id(t ->> 'name', pl ->> 'firstName', pl ->> 'familyName'), t ->> 'name',
        nullif(pl ->> 'firstName', ''), nullif(pl ->> 'familyName', ''), nullif(pl ->> 'shirtNumber', ''), nullif(pl ->> 'playingPosition', ''),
        coalesce((pl ->> 'starter')::int, 0) = 1, coalesce((pl ->> 'captain')::int, 0) = 1, public.fiba_seconds(pl ->> 'sMinutes'),
        coalesce((pl ->> 'sPoints')::smallint, 0), coalesce((pl ->> 'sFieldGoalsMade')::smallint, 0), coalesce((pl ->> 'sFieldGoalsAttempted')::smallint, 0),
        coalesce((pl ->> 'sThreePointersMade')::smallint, 0), coalesce((pl ->> 'sThreePointersAttempted')::smallint, 0),
        coalesce((pl ->> 'sFreeThrowsMade')::smallint, 0), coalesce((pl ->> 'sFreeThrowsAttempted')::smallint, 0),
        coalesce((pl ->> 'sReboundsOffensive')::smallint, 0), coalesce((pl ->> 'sReboundsDefensive')::smallint, 0), coalesce((pl ->> 'sReboundsTotal')::smallint, 0),
        coalesce((pl ->> 'sAssists')::smallint, 0), coalesce((pl ->> 'sSteals')::smallint, 0), coalesce((pl ->> 'sBlocks')::smallint, 0),
        coalesce((pl ->> 'sTurnovers')::smallint, 0), coalesce((pl ->> 'sFoulsPersonal')::smallint, 0), coalesce((pl ->> 'sFoulsOn')::smallint, 0),
        coalesce((pl ->> 'sPlusMinusPoints')::smallint, 0), coalesce((pl ->> 'eff_1')::smallint, 0)
      )
      -- Dva igrača istog imena u ekipi: drugi se ne upisuje (rijetko; ID je klub + ime)
      on conflict (game_id, side, player_id) do nothing;
    end loop;
  end loop;
  perform public.fiba_link_licenses(game);
end $function$;

CREATE OR REPLACE FUNCTION public.fiba_import_game(gid bigint, comp integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  res extensions.http_response;
  d jsonb;
  home text;
  away text;
  cat text;
  ycat text;
  m record;
  started boolean;
  ended boolean;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  res := extensions.http_get('https://fibalivestats.dcd.shared.geniussports.com/data/' || gid || '/data.json');
  if res.status <> 200 then return false; end if;
  d := res.content::jsonb;
  home := nullif(trim(d -> 'tm' -> '1' ->> 'name'), '');
  away := nullif(trim(d -> 'tm' -> '2' ->> 'name'), '');
  if home is null or away is null then return false; end if;

  -- Omladinska liga: kategorija iz naziva (U14/U16/U18), jer isti klubovi igraju u više kategorija istog dana
  ycat := case when comp = 50399 then public.fiba_youth_category(home, away) end;

  -- Naša utakmica istih ekipa oko sada (termin i kategorija)
  select mm.starts_at, c.category, c.id as competition_id into m
    from public.matches mm
    join public.competitions c on c.id = mm.competition_id
    join public.teams h on h.id = mm.home_team_id
    join public.teams a on a.id = mm.away_team_id
   where mm.starts_at between now() - interval '1 day' and now() + interval '1 day'
     and mm.status <> 'cancelled'
     and case when comp = 50399
              then c.category in ('pioniri', 'kadeti', 'juniori', 'pionirke', 'kadetkinje') and (ycat is null or c.category = ycat)
              else c.id in ('d74bc0b4-99f1-4313-8c15-463f76d06764', '443667aa-44cf-4c3c-9934-5b3d426c8de4', 'a6358eb7-260f-48d4-95d2-7988b9bca13c') end
     and ((public.fiba_team_word(h.name) = public.fiba_team_word(home) and public.fiba_team_word(a.name) = public.fiba_team_word(away))
       or (public.fiba_team_word(h.name) = public.fiba_team_word(away) and public.fiba_team_word(a.name) = public.fiba_team_word(home)))
   order by mm.fiba_game_id is not null, abs(extract(epoch from (mm.starts_at - now())))
   limit 1;

  cat := case when comp = 50399 then coalesce(ycat, m.category)
              else coalesce(public.fiba_league_category(home, away), 'a1') end;
  started := coalesce(jsonb_array_length(d -> 'pbp'), 0) > 0;
  ended := exists (select 1 from jsonb_array_elements(d -> 'pbp') e where e ->> 'actionType' = 'game' and e ->> 'subType' = 'end');

  insert into public.fiba_games (id, competition_id, category, starts_at, status, live, home_name, away_name, home_logo, away_logo, home_score, away_score, updated_at)
  values (
    gid, comp, cat,
    -- data.json nema termin: termin naše utakmice, inače sada (zapisničar otvara utakmicu pred početak)
    coalesce(m.starts_at, now()),
    case when ended then 'COMPLETE' when started then 'IN_PROGRESS' else 'SCHEDULED' end,
    started and not ended,
    coalesce(public.fiba_league_team(cat, home), home),
    coalesce(public.fiba_league_team(cat, away), away),
    nullif(d -> 'tm' -> '1' -> 'logoT' ->> 'url', ''),
    nullif(d -> 'tm' -> '2' -> 'logoT' ->> 'url', ''),
    case when started then (d -> 'tm' -> '1' ->> 'score')::smallint end,
    case when started then (d -> 'tm' -> '2' ->> 'score')::smallint end,
    now()
  )
  on conflict (id) do update set
    -- Otvorena tek na novom terminu, a FIBA drži stari datum: uzima se novi, inače je link_fiba_youth (±1 dan) ne nađe
    starts_at = case
      when fiba_games.status in ('SCHEDULED', 'READY') and abs(extract(epoch from (fiba_games.starts_at - excluded.starts_at))) > 86400
      then excluded.starts_at else fiba_games.starts_at end,
    category = coalesce(fiba_games.category, excluded.category),
    home_name = coalesce(public.fiba_league_team(coalesce(fiba_games.category, excluded.category), home), home),
    away_name = coalesce(public.fiba_league_team(coalesce(fiba_games.category, excluded.category), away), away),
    home_logo = coalesce(excluded.home_logo, fiba_games.home_logo),
    away_logo = coalesce(excluded.away_logo, fiba_games.away_logo),
    status = case when fiba_games.status = 'COMPLETE' then fiba_games.status else excluded.status end,
    live = case when fiba_games.status = 'COMPLETE' then false else excluded.live end,
    home_score = coalesce(excluded.home_score, fiba_games.home_score),
    away_score = coalesce(excluded.away_score, fiba_games.away_score),
    updated_at = now();

  -- Povezana prije početka: domaćin/gost po stvarnim FIBA ekipama
  update public.matches mm set fiba_swapped = public.fiba_is_swapped(mm.id, gid)
   where mm.fiba_game_id = gid
     and not exists (select 1 from public.match_periods mp where mp.match_id = mm.id and mp.updated_by is not null);
  return true;
end $function$;

insert into public.fiba_game_fixes (game_id, away_name, starts_at, note)
values (2966635, 'REALWAY AKADEMIJA', '2026-12-12 09:30:00+00', 'Otvorena za Bijeli – Akademija (br. 29) umjesto Bijeli – Plavi (br. 15)')
on conflict (game_id) do nothing;

update public.matches set fiba_game_id = null, fiba_swapped = false
 where id = 'eaa3eb98-cbc3-4b39-b5ce-a31b5eb77a71' and fiba_game_id = 2966635;
update public.matches set fiba_game_id = 2966635, fiba_swapped = false
 where id = '1648a22f-618f-4292-9062-1990531f2279' and fiba_game_id is null;
update public.fiba_games set away_name = away_name where id = 2966635;

-- Odgođena Koš – Igman Richmond Park (juniori br. 17) iz vremena prije skeniranja: prati se dok se ne otvori
insert into public.fiba_pending_games (id, competition_id) values (2960832, 50399) on conflict (id) do nothing;
