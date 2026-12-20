-- FIBA utakmica koju zapisničar nije zatvorio na LiveStats (nema akcije "game end"): sync_fiba_stats je poslije 4 h
-- ipak uzme kao gotovu (box score, COMPLETE), ali povezana utakmica u aplikaciji ostaje "uživo", jer je završenom
-- označava samo sync_fiba_periods kad stigne kraj. Tabela i bilten takve utakmice ne broje
-- (ŽKK Play Off – ŽKK Mladost Ilijaš, Pionirke 1. kolo, 20.12.2026., LiveStats stao 7 s prije kraja).
-- Sada i sync_fiba_stats završava povezanu utakmicu koja je uživo.

create or replace function public.sync_fiba_stats(max_games integer default 15)
returns integer
language plpgsql security definer set search_path = public, extensions
as $function$
declare
  g record;
  res extensions.http_response;
  d jsonb;
  ended boolean;
  n int := 0;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  for g in
    select id, starts_at from public.fiba_games
     where stats_at is null
       and (status in ('COMPLETE', 'FINISHED', 'CONFIRMED') or starts_at < now() - interval '90 minutes')
     order by starts_at desc nulls last
     limit max_games
  loop
    begin
      res := extensions.http_get('https://fibalivestats.dcd.shared.geniussports.com/data/' || g.id || '/data.json');
      if res.status <> 200 then
        -- Utakmica koju FIBA nema (nikad pokrenuta): ne pokušava se ponovo
        if res.status = 404 and g.starts_at < now() - interval '2 days' then
          update public.fiba_games set stats_at = now() where id = g.id;
        end if;
        continue;
      end if;
      d := res.content::jsonb;
      if coalesce(jsonb_array_length(d -> 'pbp'), 0) = 0 then
        if g.starts_at < now() - interval '2 days' then update public.fiba_games set stats_at = now() where id = g.id; end if;
        continue;
      end if;
      ended := exists (select 1 from jsonb_array_elements(d -> 'pbp') e where e ->> 'actionType' = 'game' and e ->> 'subType' = 'end');
      -- Utakmica još traje: sljedeći krug
      if not ended and g.starts_at >= now() - interval '4 hours' then continue; end if;
      perform public.fiba_store_box_score(g.id, d);
      update public.fiba_games set
        stats_at = now(),
        status = 'COMPLETE',
        live = false,
        home_score = coalesce((d -> 'tm' -> '1' ->> 'score')::smallint, home_score),
        away_score = coalesce((d -> 'tm' -> '2' ->> 'score')::smallint, away_score)
      where id = g.id;
      update public.matches set status = 'finished' where fiba_game_id = g.id and status = 'live';
      n := n + 1;
    exception when others then
      raise warning 'FIBA box score %: %', g.id, sqlerrm;
    end;
  end loop;
  begin
    perform public.fiba_link_licenses();
  exception when others then
    raise warning 'FIBA licence: %', sqlerrm;
  end;
  return n;
end $function$;

-- Utakmice koje su do sada ovako ostale uživo
update public.matches m
   set status = 'finished'
  from public.fiba_games g
 where g.id = m.fiba_game_id
   and m.status = 'live'
   and g.status = 'COMPLETE'
   and g.stats_at is not null;
