-- Attrezzatura delle palestre (Nave 12/12). Il coach segna cosa c'è in palestra (cavi regolabili, manubri, hack squat...)
-- e gli esercizi del catalogo si filtrano da soli: con i cavi si fanno tutti gli esercizi ai cavi, l'hack squat solo se c'è
-- la macchina. Il segno sul singolo esercizio (gym_exercises) resta come eccezione e vince sempre.
-- Oltre alle palestre ci sono le home gym degli atleti, che di solito hanno molte meno cose.

alter table public.gyms add column if not exists kind text not null default 'palestra'
  check (kind in ('palestra', 'casa'));

-- Voci dell'attrezzatura: id dell'elenco in src/lib/gymEquipment.js (bilanciere, cavi, hack_squat...).
create table public.gym_equipment (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  item text not null check (item ~ '^[a-z_]{2,40}$'),
  created_at timestamptz not null default now(),
  primary key (gym_id, item)
);
alter table public.gym_equipment enable row level security;

-- Cosa serve a un esercizio, se il coach lo vuole dire lui (altrimenti l'app lo deduce da nome e attrezzo).
alter table public.exercises add column if not exists needs text[]
  check (needs is null or cardinality(needs) <= 8);

-- Il coach della palestra legge e scrive; il master legge; l'atleta legge l'attrezzatura della palestra in cui si allena.
create policy gym_equipment_read on public.gym_equipment for select to authenticated
  using (public.gym_owner(gym_id) = auth.uid() or public.is_master() or exists (
    select 1 from public.care_links l where l.gym_id = gym_equipment.gym_id and l.athlete_id = auth.uid() and l.status = 'active'));
create policy gym_equipment_write on public.gym_equipment for all to authenticated
  using (public.gym_owner(gym_id) = auth.uid())
  with check (public.gym_owner(gym_id) = auth.uid());
grant select, insert, delete on public.gym_equipment to authenticated;

-- RS Fitness Club (palestra di Nave Test): elenco provvisorio, dagli esercizi che Nave fa già lì.
-- Nave manderà l'elenco vero dei macchinari: si corregge dalla scheda della palestra.
do $$
declare
  gym uuid := (select g.id from public.gyms g join auth.users u on u.id = g.owner_id
    where u.email = 'rugge@test.it' and g.name = 'RS Fitness Club' limit 1);
begin
  if gym is null then return; end if;
  insert into public.gym_equipment (gym_id, item)
  select gym, unnest(array['bilanciere', 'manubri', 'panca', 'rack', 'cavi', 'lat_machine', 'pulley', 'multipower',
    'leg_press', 'hack_squat', 'leg_curl', 'adductor', 'sbarra', 'panca_romana'])
  on conflict do nothing;
end $$;
