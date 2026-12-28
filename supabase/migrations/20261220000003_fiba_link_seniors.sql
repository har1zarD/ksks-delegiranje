-- Seniorske utakmice bez rezultata, iako ih FIBA LiveStats ima (provjera 20.12.2026.):
-- * Premijer liga BiH (FIBA 50128) i Premijer liga BiH — žene (FIBA 50228) se nikad nisu povezivale: link_fiba_ksbih
--   je gledao samo FIBA takmičenje 50201 (A1, A2 jug, A1 žene). Ni Play Off – Čelik od 19.12. nije dobio rezultat.
-- * Muška A1 liga KSBiH se povezivala tek od 6.12.2026. Nijedna starija nema upisan rezultat, pa veza ne mijenja ništa uneseno.
-- * "KK IUS-Famos" je fiba_team_word "ius-famos", a FIBA "UKK IUS FAMOS" je "ius": riječ se sada poredi do crtice.
-- * Završena utakmica dobija i konačni rezultat iz FIBA kad četvrtine nisu dostupne (ranije samo neodigrana).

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
    with leagues (competition_id, category, fiba_competition) as (
      values ('d74bc0b4-99f1-4313-8c15-463f76d06764'::uuid, 'a2', 50201),      -- A2 liga jug KSBiH
             ('443667aa-44cf-4c3c-9934-5b3d426c8de4'::uuid, 'a1_z', 50201),    -- A1 liga žene KSBiH
             ('a6358eb7-260f-48d4-95d2-7988b9bca13c'::uuid, 'a1', 50201),      -- A1 liga KSBiH
             ('a8370412-e1dc-455e-8ee9-126ebdce01d6'::uuid, 'plbih', 50128),   -- Premijer liga BiH
             ('f84eda48-7ea2-43c1-a347-824583d160ae'::uuid, 'plbih_z', 50228)  -- Premijer liga BiH — žene
    ),
    pairs as (
      select m.id as match_id, m.status as match_status, m.starts_at as match_starts_at, lg.category,
             g.id as game_id, g.status, g.starts_at as game_starts_at, g.home_score as game_home, g.away_score as game_away,
             (g.status = 'COMPLETE' and g.home_score is not null and g.away_score is not null) as done,
             split_part(public.fiba_team_word(g.home_name), '-', 1) = split_part(public.fiba_team_word(h.name), '-', 1)
               and split_part(public.fiba_team_word(g.away_name), '-', 1) = split_part(public.fiba_team_word(a.name), '-', 1) as same,
             split_part(public.fiba_team_word(g.home_name), '-', 1) = split_part(public.fiba_team_word(a.name), '-', 1)
               and split_part(public.fiba_team_word(g.away_name), '-', 1) = split_part(public.fiba_team_word(h.name), '-', 1)
               and split_part(public.fiba_team_word(h.name), '-', 1) <> split_part(public.fiba_team_word(a.name), '-', 1) as reversed
        from public.matches m
        join leagues lg on lg.competition_id = m.competition_id
        join public.teams h on h.id = m.home_team_id
        join public.teams a on a.id = m.away_team_id
        join public.fiba_games g on g.competition_id = lg.fiba_competition
       where m.fiba_game_id is null
         and m.status <> 'cancelled'
         and g.starts_at between m.starts_at - interval '30 days' and m.starts_at + interval '150 days'
         and not exists (select 1 from public.matches x where x.fiba_game_id = g.id)
         -- Muška A1 liga je u istom FIBA takmičenju: ""Konjic"", ""Brcko Distrikt"" i ""Celik"" nisu ženske ekipe
         and not (lg.category = 'a1_z' and (g.home_name in ('Konjic', 'Brcko Distrikt', 'KK  Brcko', 'Celik') or g.away_name in ('Konjic', 'Brcko Distrikt', 'KK  Brcko', 'Celik')))
         and (lg.category <> 'a1' or coalesce(g.category, 'a1') = 'a1')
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
        -- Odigrana na FIBA: stvarni termin, četvrtine, pa završena
        update public.matches set starts_at = l.game_starts_at where id = l.match_id;
        perform public.fiba_pull_periods(l.match_id, l.game_id);
        update public.matches set status = 'finished' where id = l.match_id;
      elsif l.status not in ('SCHEDULED', 'READY') then
        perform public.fiba_pull_periods(l.match_id, l.game_id);
        -- Već odigrana: odmah završena (dalje sync_fiba_periods)
        if l.status in ('COMPLETE', 'FINISHED', 'CONFIRMED') then
          update public.matches set status = 'finished' where id = l.match_id and status in ('scheduled', 'live');
        end if;
      end if;
      -- Bez četvrtina ostaje konačan rezultat iz FIBA
      if l.done then
        update public.matches
           set home_score = case when l.swapped then l.game_away else l.game_home end,
               away_score = case when l.swapped then l.game_home else l.game_away end
         where id = l.match_id and (home_score is null or away_score is null);
      end if;
      n := n + 1;
    exception when others then
      raise warning 'FIBA KSBiH veza % (FIBA %): %', l.match_id, l.game_id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

-- KK IUS-Famos – KK Kakanj: kod nas 6.12. 16:00, na FIBA 7.12. u 17:30 (2963707), izvan ±1 dan; termin se ne mijenja
update public.matches
   set fiba_game_id = 2963707, fiba_swapped = false
 where id = (select m.id from public.matches m
               join public.teams h on h.id = m.home_team_id
               join public.teams a on a.id = m.away_team_id
              where m.competition_id = 'a6358eb7-260f-48d4-95d2-7988b9bca13c' and h.name = 'KK IUS-Famos' and a.name = 'KK Kakanj'
                and m.starts_at = '2026-12-06 15:00:00+00')
   and fiba_game_id is null
   and not exists (select 1 from public.matches x where x.fiba_game_id = 2963707);
select public.fiba_pull_periods(m.id, 2963707) from public.matches m where m.fiba_game_id = 2963707;
update public.matches m
   set home_score = g.home_score, away_score = g.away_score
  from public.fiba_games g
 where g.id = 2963707 and m.fiba_game_id = g.id and m.home_score is null;

select public.link_fiba_ksbih();
