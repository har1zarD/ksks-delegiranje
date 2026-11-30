-- Neodigrane utakmice (korisnik, 2026-11-30): cron je svaku prošlu utakmicu označavao završenom, pa su i one koje se
-- nisu igrale (bez rezultata i bez ijednog delegiranog) stajale među odigranim kao "Završena". Takva utakmica sada
-- postaje odgođena i ostaje među predstojećim dok ne dobije novi termin (ili rezultat iz FIBA-e).
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'finish-played-matches';
end $$;

select cron.schedule(
  'finish-played-matches',
  '7 * * * *',
  $job$
    update public.matches m
    set status = case
      when m.home_score is null and not exists (
        select 1 from public.assignments a where a.match_id = m.id and a.status in ('pending', 'accepted')
      ) then 'postponed'::public.match_status
      else 'finished'::public.match_status
    end
    where m.status in ('scheduled', 'live')
      -- dan utakmice (po Sarajevu) je prošao
      and (m.starts_at at time zone 'Europe/Sarajevo')::date < (now() at time zone 'Europe/Sarajevo')::date
      -- i sigurno je gotova (kasni termin, produžeci)
      and m.starts_at < now() - interval '3 hours'
  $job$
);

-- Postojeće: automatski završene (bez finished_by) bez rezultata i bez delegiranih
update public.matches m
set status = 'postponed'
where m.status = 'finished'
  and m.finished_by is null
  and m.home_score is null
  and not exists (
    select 1 from public.assignments a where a.match_id = m.id and a.status in ('pending', 'accepted')
  );
