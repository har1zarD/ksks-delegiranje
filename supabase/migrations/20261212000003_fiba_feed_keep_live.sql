-- FIBA feed kasni: utakmicu koja teče vodi kao SCHEDULED bez rezultata, pa je svake 2 minute gasio status uživo i rezultat
-- koje upisuje sync_fiba_periods. Utakmica u toku se iz feeda više ne vraća na zakazanu.

CREATE OR REPLACE FUNCTION public.sync_fiba_feed()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  c record;
  res extensions.http_response;
  n int := 0;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  for c in select id, category from public.fiba_competitions where active loop
    begin
      res := extensions.http_get('https://fibalivestats.dcd.shared.geniussports.com/data/competition/' || c.id || '.json');
      if res.status <> 200 or jsonb_typeof(res.content::jsonb) <> 'array' then continue; end if;
      insert into public.fiba_games (id, competition_id, category, starts_at, status, live, home_name, away_name, home_logo, away_logo, home_score, away_score, updated_at)
      select
        (r ->> 'matchId')::bigint, c.id, k.category,
        (r ->> 'matchTimeUTC')::timestamp at time zone 'UTC',
        r ->> 'matchStatus', (r ->> 'live') = '1',
        coalesce(public.fiba_league_team(k.category, r ->> 'homename'), r ->> 'homename'),
        coalesce(public.fiba_league_team(k.category, r ->> 'awayname'), r ->> 'awayname'),
        nullif(r ->> 'homelogo', ''), nullif(r ->> 'awaylogo', ''),
        case when r ->> 'matchStatus' in ('SCHEDULED', 'READY') then null else nullif(r ->> 'homescore', '')::smallint end,
        case when r ->> 'matchStatus' in ('SCHEDULED', 'READY') then null else nullif(r ->> 'awayscore', '')::smallint end,
        now()
      from jsonb_array_elements(res.content::jsonb) r
      cross join lateral (
        select coalesce(
          case when c.id = 50201 then public.fiba_league_category(r ->> 'homename', r ->> 'awayname') end,
          c.category,
          public.fiba_youth_category(r ->> 'homename', r ->> 'awayname')
        ) as category
      ) k
      where r ->> 'matchTimeUTC' is not null
      on conflict (id) do update set
        starts_at = excluded.starts_at,
        -- Naziv koji je liga saveza već dobila (npr. utakmica povezana s našom) ostaje naš
        home_name = coalesce(public.fiba_league_team(fiba_games.category, excluded.home_name), excluded.home_name),
        away_name = coalesce(public.fiba_league_team(fiba_games.category, excluded.away_name), excluded.away_name),
        home_logo = excluded.home_logo, away_logo = excluded.away_logo,
        -- Završena utakmica (box score ili kraj u utakmici) ostaje završena dok feed ne javi konačan rezultat
        -- (zakazana, "u toku" ili prazan rezultat u zakašnjelom feedu je ne vraćaju)
        -- Utakmica koja po LiveStats već teče ostaje u toku i kad feed kasni i još je vodi kao zakazanu
        status = case when fiba_games.status = 'IN_PROGRESS' and excluded.status in ('SCHEDULED', 'READY') then fiba_games.status when fiba_games.status = 'COMPLETE' and excluded.status not in ('COMPLETE', 'FINISHED', 'CONFIRMED') then fiba_games.status else excluded.status end,
        live = case when fiba_games.status = 'IN_PROGRESS' and excluded.status in ('SCHEDULED', 'READY') then fiba_games.live when fiba_games.status = 'COMPLETE' and excluded.status not in ('COMPLETE', 'FINISHED', 'CONFIRMED') then false else excluded.live end,
        home_score = case when fiba_games.status = 'IN_PROGRESS' and excluded.status in ('SCHEDULED', 'READY') then fiba_games.home_score when fiba_games.status = 'COMPLETE' and (excluded.status not in ('COMPLETE', 'FINISHED', 'CONFIRMED') or excluded.home_score is null) then fiba_games.home_score else excluded.home_score end,
        away_score = case when fiba_games.status = 'IN_PROGRESS' and excluded.status in ('SCHEDULED', 'READY') then fiba_games.away_score when fiba_games.status = 'COMPLETE' and (excluded.status not in ('COMPLETE', 'FINISHED', 'CONFIRMED') or excluded.away_score is null) then fiba_games.away_score else excluded.away_score end,
        -- Kategorija omladinske lige se ne dira kad je već postavljena (uvoz); "a1" iz takmičenja 50201 ispravlja liga po ekipama
        category = case
          when fiba_games.category = 'a1' and excluded.category in ('a2', 'a1_z') then excluded.category
          else coalesce(fiba_games.category, excluded.category) end,
        -- Utakmica ispravljena poslije završetka (novi konačni rezultat) dobija novi box score
        stats_at = case
          when fiba_games.status = 'COMPLETE' and excluded.status not in ('COMPLETE', 'FINISHED', 'CONFIRMED') then fiba_games.stats_at
          when excluded.home_score is not null and excluded.away_score is not null
               and (fiba_games.home_score, fiba_games.away_score) is distinct from (excluded.home_score, excluded.away_score) then null
          else fiba_games.stats_at end,
        updated_at = now();
      n := n + 1;
    exception when others then
      raise warning 'FIBA feed %: %', c.id, sqlerrm;
    end;
  end loop;
  -- Utakmica koja je "a1" postala liga saveza tek u ovom krugu (on conflict čita staru kategoriju)
  perform public.fiba_league_names();
  return n;
end $function$;
