-- Frutta fuori dall'elenco del nutrizionista (Nave 23/12): l'app la stima lo stesso e dice che non è tra la consigliata;
-- l'atleta può chiedere di aggiungerla e il coach dell'alimentazione risponde sì (con i grammi) o no.
-- Un frutto accettato «per tutti» va nelle regole del coach (practice_settings, nutrition.extraFruits); qui resta la risposta.
create table public.fruit_requests (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 60),
  grams integer check (grams between 1 and 1500), -- la stima dell'app; se accettato, la porzione decisa dal coach
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'approved' or grams is not null)
);
create unique index fruit_requests_one on public.fruit_requests (athlete_id, lower(name));
create index fruit_requests_decided_by on public.fruit_requests (decided_by);
alter table public.fruit_requests enable row level security;

create policy fruit_requests_read on public.fruit_requests for select to authenticated using (
  athlete_id = (select auth.uid()) or (select public.is_master())
  or athlete_id in (select public.my_athletes('nutrition')));
-- L'atleta chiede e può ritirare la richiesta finché il coach non ha risposto.
create policy fruit_requests_insert on public.fruit_requests for insert to authenticated
  with check (athlete_id = (select auth.uid()) and status = 'pending');
create policy fruit_requests_delete on public.fruit_requests for delete to authenticated
  using (athlete_id = (select auth.uid()) and status = 'pending');
-- Risponde solo il coach dell'alimentazione, e può cambiare idea.
create policy fruit_requests_update on public.fruit_requests for update to authenticated
  using (athlete_id in (select public.my_athletes('nutrition')))
  with check (athlete_id in (select public.my_athletes('nutrition')) and status <> 'pending');
grant select, delete on public.fruit_requests to authenticated;
grant insert (athlete_id, name, grams) on public.fruit_requests to authenticated;
grant update (status, grams) on public.fruit_requests to authenticated;

-- Avvisi con il tipo già esistente delle note sui pasti: al coach quando arriva la richiesta, all'atleta quando c'è la risposta.
create or replace function public.on_fruit_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text;
begin
  if tg_op = 'INSERT' then
    select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
    for p in select professional_id from care_links
      where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
      perform public.notify(p.professional_id, 'meal_note', who || ' chiede di aggiungere un frutto',
        new.name || coalesce(', circa ' || new.grams || ' g', '') || '. Non è tra la frutta consigliata: decidi tu.',
        '/atleti/' || new.athlete_id || '?sezione=nutrizione');
    end loop;
  elsif new.status is distinct from old.status then
    perform public.notify(new.athlete_id, 'meal_note',
      case when new.status = 'approved' then new.name || ': via libera del coach' else new.name || ': meglio di no' end,
      case when new.status = 'approved' then 'Ora è tra la tua frutta, una porzione è ' || new.grams || ' g.'
        else 'Il coach preferisce che tu scelga un frutto del tuo elenco.' end,
      '/alimentazione');
  end if;
  return new;
end;
$$;
create or replace function public.stamp_fruit_request() returns trigger
language plpgsql set search_path = public as $$
begin
  new.decided_by := auth.uid();
  new.decided_at := now();
  return new;
end;
$$;
create trigger fruit_requests_stamp before update on public.fruit_requests
  for each row execute function public.stamp_fruit_request();
create trigger fruit_requests_notify after insert or update on public.fruit_requests
  for each row execute function public.on_fruit_request();
revoke execute on function public.on_fruit_request(), public.stamp_fruit_request() from public, anon, authenticated;
