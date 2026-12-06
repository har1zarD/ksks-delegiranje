-- FIBA feed takmičenja (data/competition/<id>.json) za naše lige od 4.12.2026. ~22h se ne osvježava (Last-Modified
-- stoji, u feedu ostale samo utakmice 5.12. kao SCHEDULED), a utakmice se i dalje prenose na LiveStats. Bez feeda
-- utakmice ne ulaze u fiba_games, link_fiba_youth / link_fiba_ksbih ih ne povezuju i nema rezultata uživo.
--
-- Zamjena za feed:
-- 1) scan_fiba_ids: stranica fibalivestats …/u/BIH/<id>/ postoji (200) samo za utakmice saveza BiH, i to odmah kad je
--    utakmica kreirana u FIBA Organizer-u (prije početka), i u sebi ima <input id="compId">. Brojevi su globalni i rastu
--    redom kreiranja, pa se skenira od najvećeg poznatog broja naprijed; utakmice naših takmičenja idu u fiba_pending_games.
-- 2) check_fiba_pending: data.json utakmice postoji tek kad je zapisničar otvori u LiveStats (prije prvog koša); tada se
--    utakmica uvozi u fiba_games (ekipe, termin naše utakmice) i odmah povezuje. Dalje rade sync_fiba_periods / sync_fiba_stats.

drop function if exists public.discover_fiba_games(interval);
drop table if exists public.fiba_foreign_games;

-- Utakmice naših FIBA takmičenja koje LiveStats još nema (kreirane, nepokrenute)
create table if not exists public.fiba_pending_games (
  id bigint primary key,
  competition_id integer not null,
  found_at timestamptz not null default now()
);
alter table public.fiba_pending_games enable row level security;

-- Dokle je stiglo skeniranje brojeva
create table if not exists public.fiba_scan_state (
  id smallint primary key default 1 check (id = 1),
  next_id bigint not null
);
alter table public.fiba_scan_state enable row level security;

-- Uvoz jedne utakmice iz data.json (poznato FIBA takmičenje); false dok LiveStats nema ekipe
create or replace function public.fiba_import_game(gid bigint, comp integer)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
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
  on conflict (id) do nothing;
  return true;
end $function$;

-- Pending utakmice koje je zapisničar otvorio: uvoz i veza
create or replace function public.check_fiba_pending()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  p record;
  res extensions.http_response;
  n int := 0;
begin
  delete from public.fiba_pending_games pg where exists (select 1 from public.fiba_games g where g.id = pg.id);
  -- Nikad pokrenute (otkazane, obrisane) se ne provjeravaju vječno
  delete from public.fiba_pending_games where found_at < now() - interval '60 days';

  for p in select id, competition_id from public.fiba_pending_games order by id loop
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '3000');
      res := extensions.http((
        'GET', 'https://fibalivestats.dcd.shared.geniussports.com/data/' || p.id || '/data.json',
        array[extensions.http_header('Range', 'bytes=0-1')], null, null
      )::extensions.http_request);
      if res.status not in (200, 206) then continue; end if;
      if public.fiba_import_game(p.id, p.competition_id) then
        delete from public.fiba_pending_games where id = p.id;
        n := n + 1;
      end if;
    exception when others then
      raise warning 'FIBA pending %: %', p.id, sqlerrm;
    end;
  end loop;

  if n > 0 then
    perform public.link_fiba_youth();
    perform public.link_fiba_ksbih();
  end if;
  return n;
end $function$;

-- Skeniranje novih FIBA brojeva (stranica u/BIH/<id>/ postoji samo za utakmice saveza BiH)
create or replace function public.scan_fiba_ids(budget interval default interval '20 seconds')
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  t0 timestamptz := clock_timestamp();
  lo bigint;
  hi bigint;
  gid bigint;
  res extensions.http_response;
  comp integer;
  n int := 0;
begin
  -- Od malo ispod najveće poznate utakmice naših takmičenja do ~sedmicu-dvije novih brojeva (~500 dnevno)
  select greatest(
           (select max(id) from public.fiba_games where competition_id in (50399, 50201)),
           (select max(id) from public.fiba_pending_games)
         ) - 200
    into lo;
  if lo is null then return 0; end if;
  hi := lo + 200 + 6000;

  select next_id into gid from public.fiba_scan_state where id = 1;
  if gid is null or gid < lo or gid > hi then gid := lo; end if;

  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '3000');
  while clock_timestamp() - t0 < budget loop
    if gid > hi then gid := lo; end if;
    if not exists (select 1 from public.fiba_games where id = gid)
       and not exists (select 1 from public.fiba_pending_games where id = gid) then
      begin
        res := extensions.http_get('https://fibalivestats.dcd.shared.geniussports.com/u/BIH/' || gid || '/');
        if res.status = 200 then
          comp := substring(res.content from 'id\s*=\s*"compId"\s*value\s*=\s*"([0-9]+)"')::integer;
          if comp in (50399, 50201) then
            insert into public.fiba_pending_games (id, competition_id) values (gid, comp) on conflict (id) do nothing;
            n := n + 1;
          end if;
        end if;
      exception when others then
        raise warning 'FIBA scan %: %', gid, sqlerrm;
      end;
    end if;
    gid := gid + 1;
  end loop;

  insert into public.fiba_scan_state (id, next_id) values (1, gid)
  on conflict (id) do update set next_id = excluded.next_id;
  return n;
end $function$;

revoke all on function public.fiba_import_game(bigint, integer) from public, anon, authenticated;
revoke all on function public.check_fiba_pending() from public, anon, authenticated;
revoke all on function public.scan_fiba_ids(interval) from public, anon, authenticated;

-- link_fiba_ksbih: i muška A1 liga KSBiH (samo utakmice od 6.12.2026, starije ostaju kako su unesene)
create or replace function public.link_fiba_ksbih()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  l record;
  n int := 0;
begin
  for l in
    with leagues (competition_id, category) as (
      values ('d74bc0b4-99f1-4313-8c15-463f76d06764'::uuid, 'a2'),   -- A2 liga jug KSBiH
             ('443667aa-44cf-4c3c-9934-5b3d426c8de4'::uuid, 'a1_z'), -- A1 liga žene KSBiH
             ('a6358eb7-260f-48d4-95d2-7988b9bca13c'::uuid, 'a1')    -- A1 liga KSBiH
    ),
    pairs as (
      select m.id as match_id, m.status as match_status, m.starts_at as match_starts_at, lg.category,
             g.id as game_id, g.status, g.starts_at as game_starts_at, g.home_score as game_home, g.away_score as game_away,
             (g.status = 'COMPLETE' and g.home_score is not null and g.away_score is not null) as done,
             public.fiba_team_word(g.home_name) = public.fiba_team_word(h.name)
               and public.fiba_team_word(g.away_name) = public.fiba_team_word(a.name) as same,
             public.fiba_team_word(g.home_name) = public.fiba_team_word(a.name)
               and public.fiba_team_word(g.away_name) = public.fiba_team_word(h.name)
               and public.fiba_team_word(h.name) <> public.fiba_team_word(a.name) as reversed
        from public.matches m
        join leagues lg on lg.competition_id = m.competition_id
        join public.teams h on h.id = m.home_team_id
        join public.teams a on a.id = m.away_team_id
        join public.fiba_games g on g.competition_id = 50201
       where m.fiba_game_id is null
         and m.status <> 'cancelled'
         and g.starts_at between m.starts_at - interval '30 days' and m.starts_at + interval '150 days'
         and not exists (select 1 from public.matches x where x.fiba_game_id = g.id)
         -- Muška A1 liga je u istom FIBA takmičenju: ""Konjic"", ""Brcko Distrikt"" i ""Celik"" nisu ženske ekipe
         and not (lg.category = 'a1_z' and (g.home_name in ('Konjic', 'Brcko Distrikt', 'KK  Brcko', 'Celik') or g.away_name in ('Konjic', 'Brcko Distrikt', 'KK  Brcko', 'Celik')))
         and (lg.category <> 'a1' or (coalesce(g.category, 'a1') = 'a1' and m.starts_at >= '2026-12-06'))
    ),
    cand as (
      select p.*, p.reversed as swapped,
             count(*) over (partition by p.match_id) as per_match,
             count(*) over (partition by p.game_id) as per_game
        from pairs p
       where (p.same or p.reversed)
         and (
           -- Oko termina (i zakazana FIBA utakmica, za četvrtine uživo)
           p.game_starts_at between p.match_starts_at - interval '1 day' and p.match_starts_at + interval '1 day'
           -- Neodigrana kod nas, a završena na FIBA: od 30 dana prije do 60 dana poslije termina
           or (p.done and p.match_status in ('scheduled', 'live', 'postponed')
               and p.game_starts_at between p.match_starts_at - interval '30 days' and p.match_starts_at + interval '60 days')
           -- Odgođena kod istog domaćina: do 150 dana poslije termina
           or (p.done and p.same and p.match_status = 'postponed' and p.game_starts_at > p.match_starts_at)
         )
    )
    select * from cand where per_match = 1 and per_game = 1
  loop
    begin
      update public.matches set fiba_game_id = l.game_id, fiba_swapped = l.swapped where id = l.match_id and fiba_game_id is null;
      update public.fiba_games set category = l.category where id = l.game_id;
      if l.done and l.match_status <> 'finished' then
        -- Odigrana na FIBA: stvarni termin, četvrtine, pa završena; bez četvrtina ostaje konačan rezultat iz FIBA
        update public.matches set starts_at = l.game_starts_at where id = l.match_id;
        perform public.fiba_pull_periods(l.match_id, l.game_id);
        update public.matches set status = 'finished' where id = l.match_id;
        update public.matches
           set home_score = case when l.swapped then l.game_away else l.game_home end,
               away_score = case when l.swapped then l.game_home else l.game_away end
         where id = l.match_id and (home_score is null or away_score is null);
      elsif l.status not in ('SCHEDULED', 'READY') then
        perform public.fiba_pull_periods(l.match_id, l.game_id);
        -- Već odigrana: odmah završena (dalje sync_fiba_periods)
        if l.status in ('COMPLETE', 'FINISHED', 'CONFIRMED') then
          update public.matches set status = 'finished' where id = l.match_id and status in ('scheduled', 'live');
        end if;
      end if;
      n := n + 1;
    exception when others then
      raise warning 'FIBA KSBiH veza % (FIBA %): %', l.match_id, l.game_id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('discover-fiba-games', 'scan-fiba-ids', 'check-fiba-pending');
end $$;

-- Novi brojevi svakih 5 minuta (20 s ≈ 300 brojeva), pokrenute utakmice svake minute (par desetina zahtjeva)
select cron.schedule('scan-fiba-ids', '*/5 * * * *', $job$ select public.scan_fiba_ids() $job$);
select cron.schedule('check-fiba-pending', '* * * * *', $job$ select public.check_fiba_pending() $job$);

-- Prvi prolaz: blok oko zadnjih utakmica, pa odmah uvoz već otvorenih
select public.scan_fiba_ids(interval '45 seconds');
select public.check_fiba_pending();
