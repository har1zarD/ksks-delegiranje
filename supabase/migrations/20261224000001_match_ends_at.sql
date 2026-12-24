-- Termin sa satnicom: utakmica (smjena na turniru) može imati kraj i jednog sudiju.
-- ends_at prazno = obična utakmica (zauzima MATCH_MINUTES od početka).
alter table public.matches add column if not exists ends_at timestamptz;

alter table public.matches drop constraint if exists matches_ends_after_start;
alter table public.matches add constraint matches_ends_after_start check (ends_at is null or ends_at > starts_at);

alter table public.matches drop constraint if exists matches_referee_count_check;
alter table public.matches add constraint matches_referee_count_check check (referee_count = any (array[1, 2, 3]));
