-- Utakmica s rezultatom koja ostane "uživo" (komesar ne klikne "Završi utakmicu", zapisničar ne zatvori FIBA LiveStats)
-- nije se brojala u tabeli do ponoći, jer finish-played-matches završava tek kad dan utakmice prođe, i to jednom na sat.
-- Bilten napravljen isti dan imao je rezultat u registraciji, a tabela ga nije brojala
-- (ŽKK Play Off – ŽKK Mladost Ilijaš, Pionirke 1. kolo, 20.12.2026.).
-- Sada: utakmica s rezultatom postaje završena 3 sata nakon početka, i istog dana. Bez rezultata ostaje staro pravilo
-- (tek kad dan prođe: završena, ili odgođena kad nema ni rezultata ni delegiranih). Cron svakih 10 minuta.
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'finish-played-matches';
end $$;

select cron.schedule(
  'finish-played-matches',
  '*/10 * * * *',
  $job$
    update public.matches m
    set status = case
      when m.home_score is null and not exists (
        select 1 from public.assignments a where a.match_id = m.id and a.status in ('pending', 'accepted')
      ) then 'postponed'::public.match_status
      else 'finished'::public.match_status
    end
    where m.status in ('scheduled', 'live')
      -- sigurno je gotova (kasni termin, produžeci)
      and m.starts_at < now() - interval '3 hours'
      and (
        -- ima rezultat: završena odmah
        m.home_score is not null
        -- bez rezultata: tek kad dan utakmice (po Sarajevu) prođe
        or (m.starts_at at time zone 'Europe/Sarajevo')::date < (now() at time zone 'Europe/Sarajevo')::date
      )
  $job$
);
