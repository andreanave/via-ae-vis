-- Regole di lettura (RLS) più veloci, senza cambiare chi vede cosa.
-- Prima ogni riga letta richiamava auth.uid(), is_master() e una ricerca in care_links. Ora queste risposte
-- si calcolano una volta per richiesta: (select auth.uid()) e gli elenchi my_athletes() / my_links().

-- 1. Elenchi di chi fa la richiesta (stesse condizioni di is_professional_of e link_party).
create or replace function public.my_athletes(module text default null)
returns setof uuid
language sql stable security definer rows 50 set search_path = public as $$
  select athlete_id from care_links
  where professional_id = auth.uid() and status = 'active'
    and (module is null or module = any (modules));
$$;

create or replace function public.my_links()
returns setof uuid
language sql stable security definer rows 50 set search_path = public as $$
  select id from care_links where auth.uid() in (athlete_id, professional_id);
$$;

revoke all on function public.my_athletes(text), public.my_links() from public, anon;
grant execute on function public.my_athletes(text), public.my_links() to authenticated;

-- 2. Schede e serie: la regola passa dalla tabella madre, che ha già la sua.
alter policy sets_read on public.set_logs
  using (exists (select 1 from public.workout_logs w where w.id = workout_id));

-- 3. Dove la regola di lettura copre già chi scrive, quella di scrittura non si controlla più a ogni lettura:
-- da "tutto" diventa inserisci / modifica / elimina, con le stesse condizioni.
do $$
declare
  r record;
  base text;
begin
  for r in
    select p.tablename, p.policyname, p.qual, coalesce(p.with_check, p.qual) as chk
    from pg_policies p
    where p.schemaname = 'public' and p.cmd = 'ALL'
      and (p.tablename, p.policyname) in (
        ('programs', 'programs_write'), ('program_sessions', 'sessions_write'),
        ('session_exercises', 'session_exercises_write'), ('exercises', 'exercises_write'),
        ('schedule_overrides', 'overrides_write'), ('gyms', 'gyms_write'),
        ('gym_exercises', 'gym_exercises_write'), ('gym_equipment', 'gym_equipment_write'),
        ('recipe_collections', 'recipe_collections_write'), ('studio_members', 'studio_members_write'))
  loop
    base := regexp_replace(r.policyname, '_write$', '');
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', base || '_insert', r.tablename, r.chk);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', base || '_update', r.tablename, r.qual, r.chk);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', base || '_delete', r.tablename, r.qual);
  end loop;
end $$;

-- 4. Riscrive le regole esistenti. Le sostituzioni valgono solo per la forma esatta indicata,
-- e chi ha già "select" davanti resta com'è: rieseguirla non cambia nulla.
do $$
declare
  r record;
  q text;
  c text;
  mine constant text := '(athlete_id = (SELECT auth.uid()) OR athlete_id IN (SELECT public.my_athletes(''\1'')) OR (SELECT public.is_master()))';
begin
  for r in select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public'
  loop
    q := r.qual;
    q := regexp_replace(q, '\mcan_read_(training|checkin)\(athlete_id\)', mine, 'g');
    q := regexp_replace(q, '\mis_professional_of\(athlete_id, ''(\w+)''::text\)', '(athlete_id IN (SELECT public.my_athletes(''\1'')))', 'g');
    q := regexp_replace(q, '\mis_professional_of\(athlete_id\)', '(athlete_id IN (SELECT public.my_athletes()))', 'g');
    q := regexp_replace(q, '\mlink_party\(care_link_id\)', '(care_link_id IN (SELECT public.my_links()))', 'g');
    q := regexp_replace(q, '(?<!SELECT )auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    q := regexp_replace(q, '(?<!SELECT )(?<!SELECT public\.)(?<!\w)(public\.)?is_master\(\)', '(SELECT public.is_master())', 'g');
    c := r.with_check;
    c := regexp_replace(c, '(?<!SELECT )auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    c := regexp_replace(c, '(?<!SELECT )(?<!SELECT public\.)(?<!\w)(public\.)?is_master\(\)', '(SELECT public.is_master())', 'g');
    if q is distinct from r.qual then
      execute format('alter policy %I on public.%I using (%s)', r.policyname, r.tablename, q);
    end if;
    if c is distinct from r.with_check then
      execute format('alter policy %I on public.%I with check (%s)', r.policyname, r.tablename, c);
    end if;
  end loop;
end $$;

-- 5. Indici doppi: la chiave unica di ogni tabella copre già le stesse ricerche.
drop index if exists public.daily_entries_athlete_day;      -- unica (athlete_id, day, moment)
drop index if exists public.meal_logs_athlete_day;          -- unica (athlete_id, day, kind, item_key)
drop index if exists public.food_alternatives_athlete_idx;  -- unica (athlete_id, plan_food, food_id)

-- 6. Avvisi di Supabase: funzione di trigger non richiamabile da fuori, search_path fisso, chiave primaria mancante
-- (senza chiave primaria la tabella non si può replicare su un altro progetto).
revoke all on function public.message_checkin_comment_check() from public, anon, authenticated;
alter function public.chat_audio_link(text) set search_path = public;
alter table public.telegram_link_attempts add column if not exists id bigint generated always as identity primary key;
