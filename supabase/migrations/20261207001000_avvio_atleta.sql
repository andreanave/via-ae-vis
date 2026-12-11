-- Avvio di un nuovo atleta (Nave 7/12): scheda anamnestica del coach, risposte dell'atleta e stato dell'avvio.
-- L'atleta vede i passi man mano che il coach li completa; quando il coach chiude l'avvio la Home torna quella piena.

-- ---------------------------------------------------------------- Stato dell'avvio sul collegamento
-- null = avvio in corso. Gli atleti già seguiti risultano già avviati; Pino (pino@test.it) parte da vuoto per provarlo.
alter table public.care_links add column setup_done_at timestamptz;
update public.care_links set setup_done_at = started_at
  where athlete_id not in (select id from auth.users where email = 'pino@test.it');

-- ---------------------------------------------------------------- Questionari del coach
-- sections = [{ title, questions: [{ key, label, type, options?, unit?, required?, maps_to? }] }]
create table public.intake_forms (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);
create unique index intake_forms_one_default on public.intake_forms (professional_id) where is_default;
alter table public.intake_forms enable row level security;

create policy intake_forms_own on public.intake_forms for all to authenticated
  using (professional_id = auth.uid())
  with check (professional_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'professional');
create policy intake_forms_master_read on public.intake_forms for select to authenticated
  using (public.is_master());
grant select, insert, update, delete on public.intake_forms to authenticated;

-- ---------------------------------------------------------------- Scheda anamnestica dell'atleta
-- form è la copia del questionario al momento dell'invio: cambiare il modello dopo non tocca le risposte.
-- Dati di salute: li vedono solo l'atleta, il professionista che l'ha mandata (se lo segue ancora) e il master.
create table public.athlete_intakes (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  professional_id uuid not null references public.profiles (id) on delete cascade,
  form jsonb not null check (jsonb_typeof(form) = 'object'),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  status text not null default 'sent' check (status in ('sent', 'done')),
  sent_at timestamptz not null default now(),
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (athlete_id, professional_id)
);
alter table public.athlete_intakes enable row level security;

create policy athlete_intakes_read on public.athlete_intakes for select to authenticated
  using (athlete_id = auth.uid()
    or (professional_id = auth.uid() and public.is_professional_of(athlete_id))
    or public.is_master());
create policy athlete_intakes_pro_insert on public.athlete_intakes for insert to authenticated
  with check (professional_id = auth.uid() and public.is_professional_of(athlete_id));
create policy athlete_intakes_update on public.athlete_intakes for update to authenticated
  using (athlete_id = auth.uid() or (professional_id = auth.uid() and public.is_professional_of(athlete_id)))
  with check (athlete_id = auth.uid() or (professional_id = auth.uid() and public.is_professional_of(athlete_id)));
create policy athlete_intakes_pro_delete on public.athlete_intakes for delete to authenticated
  using (professional_id = auth.uid() and public.is_professional_of(athlete_id));
grant select, insert, update, delete on public.athlete_intakes to authenticated;

-- Chi può cambiare cosa: l'atleta solo le risposte (finché non ha inviato) e l'invio;
-- il professionista solo il questionario e la riapertura, mai le risposte.
create or replace function public.athlete_intakes_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.athlete_id <> old.athlete_id or new.professional_id <> old.professional_id or new.sent_at <> old.sent_at then
    raise exception 'intake_fixed_fields';
  end if;
  if auth.uid() = old.athlete_id then
    if new.form <> old.form then raise exception 'intake_form_locked'; end if;
    if old.status = 'done' then raise exception 'intake_already_sent'; end if;
    new.submitted_at := case when new.status = 'done' then now() else null end;
  elsif auth.uid() = old.professional_id then
    if new.answers <> old.answers then raise exception 'intake_answers_locked'; end if;
    if new.status = 'done' and old.status <> 'done' then raise exception 'intake_only_athlete_sends'; end if;
    if new.submitted_at is distinct from old.submitted_at and new.status = 'done' then raise exception 'intake_fixed_fields'; end if;
    if new.status = 'sent' then new.submitted_at := null; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger athlete_intakes_guard before update on public.athlete_intakes
  for each row execute function public.athlete_intakes_guard();
