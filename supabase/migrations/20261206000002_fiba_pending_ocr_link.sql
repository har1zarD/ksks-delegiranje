-- Utakmice na čekanju (fiba_pending_games) se povezuju s našim prije početka, kao ranije iz feeda ("FIBA povezana").
-- LiveStats prije otvaranja utakmice nema ekipe, ali Genius share slika (webcast…/share/twitter.php?matchId=…) ima
-- šifre ekipa (domaćin lijevo) i datum/vrijeme. Aplikacija (/api/cron/fiba-ocr, pokreće je pg_cron) sliku pročita OCR-om i
-- upiše preko fiba_ocr_save; link_fiba_pending veže po tačnom terminu i šiframa ekipa.

alter table public.fiba_pending_games
  add column if not exists starts_at timestamptz,
  add column if not exists home_code text,
  add column if not exists away_code text,
  add column if not exists ocr_at timestamptz;

-- Token kojim pg_cron poziva aplikaciju (aplikacija ga provjerava u bazi, bez env varijable)
alter table public.fiba_scan_state
  add column if not exists ocr_token text not null default encode(extensions.gen_random_bytes(24), 'hex');
insert into public.fiba_scan_state (id, next_id) values (1, 0) on conflict (id) do nothing;

-- FIBA šifra ekipe ("BSN", "RLW", "KOŠ") odgovara nazivu ako su joj slova redom u nazivu, prvo slovo na početku
-- ("Bošnjak", "Realway Bijeli", "Koš B"). Bez šifre (OCR je nije pročitao): null.
create or replace function public.fiba_code_matches(code text, team text)
returns boolean
language sql
immutable parallel safe
as $function$
  select case when k = '' then null
    else regexp_replace(public.fiba_key(team), '^(kk|okk|ukk|kzk|zkk)\s+', '') ~ ('^' || regexp_replace(k, '(.)', '\1.*', 'g'))
  end
  from (select regexp_replace(public.fiba_key(code), '[^a-z0-9]', '', 'g') as k) x
$function$;

create or replace function public.link_fiba_pending()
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
    with pairs as (
      select p.id as game_id, p.competition_id as comp, m.id as match_id, m.starts_at, h.name as home, a.name as away,
             case when p.competition_id = 50399 then c.category
                  when c.id = 'd74bc0b4-99f1-4313-8c15-463f76d06764' then 'a2'
                  when c.id = '443667aa-44cf-4c3c-9934-5b3d426c8de4' then 'a1_z'
                  else 'a1' end as category,
             public.fiba_code_matches(p.home_code, h.name) as hh, public.fiba_code_matches(p.away_code, a.name) as aa,
             public.fiba_code_matches(p.home_code, a.name) as ha, public.fiba_code_matches(p.away_code, h.name) as ah
        from public.fiba_pending_games p
        join public.matches m on m.starts_at = p.starts_at
        join public.competitions c on c.id = m.competition_id
        join public.teams h on h.id = m.home_team_id
        join public.teams a on a.id = m.away_team_id
       where p.starts_at is not null
         and not exists (select 1 from public.fiba_games g where g.id = p.id)
         and m.fiba_game_id is null
         and m.status in ('scheduled', 'live')
         and case when p.competition_id = 50399
                  then c.category in ('pioniri', 'kadeti', 'juniori', 'pionirke', 'kadetkinje')
                  else c.id in ('d74bc0b4-99f1-4313-8c15-463f76d06764', '443667aa-44cf-4c3c-9934-5b3d426c8de4', 'a6358eb7-260f-48d4-95d2-7988b9bca13c') end
    ),
    scored as (
      select pairs.*,
             (hh is not false and aa is not false) as same,
             (ha is not false and ah is not false) as rev,
             (coalesce(hh, false) or coalesce(aa, false)) as same_hit,
             (coalesce(ha, false) or coalesce(ah, false)) as rev_hit
        from pairs
    ),
    ok as (
      select scored.*,
             case when same and rev then rev_hit and not same_hit else rev end as swapped
        from scored
       -- Termin + šifre bez proturječja; KSBiH (puno utakmica u isto vrijeme po BiH) traži bar jednu pogođenu šifru
       where (same or rev)
         and (comp = 50399 or same_hit or rev_hit)
    ),
    cand as (
      select ok.*,
             count(*) over (partition by game_id) as per_game,
             count(*) over (partition by match_id) as per_match
        from ok
    )
    select * from cand where per_game = 1 and per_match = 1
  loop
    begin
      insert into public.fiba_games (id, competition_id, category, starts_at, status, live, home_name, away_name, updated_at)
      values (l.game_id, l.comp, l.category, l.starts_at, 'SCHEDULED', false,
              case when l.swapped then l.away else l.home end,
              case when l.swapped then l.home else l.away end, now())
      on conflict (id) do nothing;
      update public.matches set fiba_game_id = l.game_id, fiba_swapped = l.swapped where id = l.match_id and fiba_game_id is null;
      n := n + 1;
    exception when others then
      raise warning 'FIBA pending veza % (FIBA %): %', l.match_id, l.game_id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

-- Za aplikaciju: koje slike pročitati (nove, i nepovezane svakih 6 h zbog izmjene termina)
create or replace function public.fiba_ocr_queue(token text)
returns table (id bigint)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select p.id from public.fiba_pending_games p
   where exists (select 1 from public.fiba_scan_state s where s.ocr_token = token)
     and (p.ocr_at is null
          or (p.ocr_at < now() - interval '6 hours' and not exists (select 1 from public.fiba_games g where g.id = p.id)))
   order by p.ocr_at nulls first, p.id
   limit 20
$function$;

create or replace function public.fiba_ocr_save(token text, game bigint, starts timestamptz, home text, away text)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  update public.fiba_pending_games
     set starts_at = coalesce(starts, starts_at),
         home_code = coalesce(nullif(home, ''), home_code),
         away_code = coalesce(nullif(away, ''), away_code),
         ocr_at = now()
   where id = game
     and exists (select 1 from public.fiba_scan_state s where s.ocr_token = token)
$function$;

revoke all on function public.link_fiba_pending() from public, anon, authenticated;
revoke all on function public.fiba_ocr_queue(text) from public, anon, authenticated;
revoke all on function public.fiba_ocr_save(text, bigint, timestamptz, text, text) from public, anon, authenticated;

-- Uvoz: utakmica već povezana prije početka dobija FIBA nazive, grbove i stanje; strane se provjere po stvarnim ekipama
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
  on conflict (id) do update set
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

-- Pending: pre-povezane ostaju na čekanju dok zapisničar ne otvori utakmicu (tada uvoz s pravim ekipama)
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

  perform public.link_fiba_pending();
  if n > 0 then
    perform public.link_fiba_youth();
    perform public.link_fiba_ksbih();
  end if;
  return n;
end $function$;

-- Četvrtine svake minute: i stanje FIBA utakmice (uživo / kraj / rezultat), jer ga feed takmičenja više ne javlja
create or replace function public.sync_fiba_periods()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  m record;
  res extensions.http_response;
  d jsonb;
  cur int;
  p int;
  hp smallint[];
  ap smallint[];
  ended boolean;
  n int := 0;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  for m in
    select id, fiba_game_id, fiba_swapped, status from public.matches
     where fiba_game_id is not null
       and (
         (status in ('scheduled', 'live', 'finished') and starts_at between now() - interval '6 hours' and now() + interval '30 minutes')
         or (status = 'live' and starts_at > now() - interval '1 day')
       )
       -- Četvrtine koje je ispravio savez (updated_by postavljen) FIBA više ne prepisuje
       and not exists (select 1 from public.match_periods mp where mp.match_id = matches.id and mp.updated_by is not null)
  loop
    begin
      res := extensions.http_get('https://fibalivestats.dcd.shared.geniussports.com/data/' || m.fiba_game_id || '/data.json');
      if res.status <> 200 then continue; end if;
      d := res.content::jsonb;
      -- Utakmica još nije počela u LiveStats (nema akcija)
      if coalesce(jsonb_array_length(d -> 'pbp'), 0) = 0 then continue; end if;
      hp := public.fiba_periods(d, case when m.fiba_swapped then 2 else 1 end);
      ap := public.fiba_periods(d, case when m.fiba_swapped then 1 else 2 end);
      -- Regularni dio: do tekuće četvrtine. Produžetak: sve četvrtine i svi produžeci (FIBA tada period broji od 1).
      cur := case when d ->> 'periodType' = 'OVERTIME' then 12 else least(coalesce((d ->> 'period')::int, 0), 12) end;
      for p in 1 .. least(cur, coalesce(array_length(hp, 1), 0), coalesce(array_length(ap, 1), 0)) loop
        insert into public.match_periods (match_id, period, home_points, away_points, updated_at)
        values (m.id, p, hp[p], ap[p], now())
        on conflict (match_id, period) do update
          set home_points = excluded.home_points, away_points = excluded.away_points, updated_at = now()
          where (match_periods.home_points, match_periods.away_points) is distinct from (excluded.home_points, excluded.away_points);
      end loop;
      ended := exists (select 1 from jsonb_array_elements(d -> 'pbp') e where e ->> 'actionType' = 'game' and e ->> 'subType' = 'end');
      update public.fiba_games set
        status = case when ended then 'COMPLETE' else 'IN_PROGRESS' end,
        live = not ended,
        home_score = coalesce((d -> 'tm' -> '1' ->> 'score')::smallint, home_score),
        away_score = coalesce((d -> 'tm' -> '2' ->> 'score')::smallint, away_score),
        updated_at = now()
      where id = m.fiba_game_id and stats_at is null and status <> 'COMPLETE';
      if ended then
        update public.matches set status = 'finished' where id = m.id and status <> 'finished';
      elsif m.status = 'scheduled' then
        update public.matches set status = 'live' where id = m.id;
      end if;
      n := n + 1;
    exception when others then
      raise warning 'FIBA sync % (FIBA %): %', m.id, m.fiba_game_id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

-- Skeniranje od ~3–4 dana unazad (−2000 brojeva): A1 KSBiH kolo se kreira par dana prije omladinskog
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
  select greatest(
           (select max(id) from public.fiba_games where competition_id in (50399, 50201)),
           (select max(id) from public.fiba_pending_games)
         ) - 2000
    into lo;
  if lo is null then return 0; end if;
  hi := lo + 2000 + 6000;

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

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'ocr-fiba-pending';
end $$;

-- Aplikacija čita share slike novih utakmica na čekanju (svakih 10 minuta; bez novih ne radi ništa)
select cron.schedule('ocr-fiba-pending', '*/10 * * * *', $job$
  select extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '60000');
  select status from extensions.http((
    'GET', 'https://app.ksksarajevo.ba/api/cron/fiba-ocr',
    array[extensions.http_header('x-fiba-token', (select ocr_token from public.fiba_scan_state where id = 1))], null, null
  )::extensions.http_request);
$job$);
