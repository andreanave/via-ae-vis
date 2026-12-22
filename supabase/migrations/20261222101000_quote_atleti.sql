-- Quote degli atleti segnate a mano (scelta di Nave 21/12): importo, scadenza, pagato sì/no.
-- Le scrivono il master e il coach dell'atleta. L'atleta non le vede. Nessun incasso nell'app.
create table public.athlete_fees (
  id uuid primary key default gen_random_uuid(),
  care_link_id uuid not null references public.care_links (id) on delete cascade,
  title text not null default '' check (length(title) <= 80),
  amount_cents int not null check (amount_cents between 0 and 10000000),
  due_on date not null,
  every_months int not null default 1 check (every_months between 0 and 12), -- 0 = una volta sola
  -- Giorno del mese di partenza: chi scade il 31 torna al 31 dopo febbraio.
  anchor_day int not null default 1 check (anchor_day between 1 and 31),
  paid_on date,
  note text not null default '' check (length(note) <= 500),
  previous_id uuid unique references public.athlete_fees (id) on delete set null,
  reminded int not null default 0, -- 0 niente, 1 avvisato prima della scadenza, 2 avvisato dopo
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index athlete_fees_link on public.athlete_fees (care_link_id, due_on desc);
create index athlete_fees_open on public.athlete_fees (due_on) where paid_on is null;
create index athlete_fees_created_by on public.athlete_fees (created_by);
alter table public.athlete_fees enable row level security;
revoke all on public.athlete_fees from public, anon, authenticated;
grant select, delete on public.athlete_fees to authenticated;
grant insert (care_link_id, title, amount_cents, due_on, every_months, note) on public.athlete_fees to authenticated;
grant update (title, amount_cents, due_on, every_months, note) on public.athlete_fees to authenticated;

create or replace function public.can_manage_fees(link uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_master() or exists (
    select 1 from care_links where id = link and professional_id = auth.uid() and status = 'active');
$$;
revoke all on function public.can_manage_fees(uuid) from public, anon;
grant execute on function public.can_manage_fees(uuid) to authenticated;

create policy athlete_fees_all on public.athlete_fees for all to authenticated
  using (public.can_manage_fees(care_link_id)) with check (public.can_manage_fees(care_link_id));

create or replace function public.athlete_fees_dates() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.previous_id is null then new.anchor_day := extract(day from new.due_on); end if;
  elsif new.due_on is distinct from old.due_on then
    new.anchor_day := extract(day from new.due_on);
    new.reminded := 0;
  end if;
  return new;
end;
$$;
create trigger athlete_fees_dates before insert or update on public.athlete_fees
  for each row execute function public.athlete_fees_dates();

-- Segna pagata (con la data) o torna indietro (null). Se la quota si ripete, nasce da sola la prossima.
create or replace function public.fee_set_paid(fee uuid, paid date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f athlete_fees%rowtype;
  first_day date;
  next_id uuid;
begin
  select * into f from athlete_fees where id = fee for update;
  if not found or not public.can_manage_fees(f.care_link_id) then raise exception 'forbidden'; end if;
  update athlete_fees set paid_on = paid where id = fee;
  if paid is null then
    delete from athlete_fees where previous_id = fee and paid_on is null;
    return null;
  end if;
  if f.every_months > 0 then
    first_day := (date_trunc('month', f.due_on) + make_interval(months => f.every_months))::date;
    insert into athlete_fees (care_link_id, title, amount_cents, due_on, every_months, anchor_day, note, previous_id, created_by)
    values (f.care_link_id, f.title, f.amount_cents,
      first_day + least(f.anchor_day, extract(day from first_day + interval '1 month' - interval '1 day')::int) - 1,
      f.every_months, f.anchor_day, f.note, f.id, auth.uid())
    on conflict (previous_id) do nothing
    returning id into next_id;
  end if;
  return next_id;
end;
$$;
revoke all on function public.fee_set_paid(uuid, date) from public, anon;
grant execute on function public.fee_set_paid(uuid, date) to authenticated;

-- Avviso al coach, una volta 3 giorni prima e una volta dopo la scadenza. Un solo avviso per coach con il conteggio.
create or replace function public.quote_promemoria(today date default (now() at time zone 'Europe/Rome')::date) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    with due as (
      update athlete_fees f set reminded = case when f.due_on < today then 2 else 1 end
      from care_links l
      where l.id = f.care_link_id and l.status = 'active' and f.paid_on is null
        and ((f.due_on < today and f.reminded < 2) or (f.due_on between today and today + 3 and f.reminded < 1))
      returning l.professional_id as coach, f.due_on
    )
    select coach, count(*) filter (where due_on < today) late, count(*) filter (where due_on >= today) soon from due group by coach
  loop
    insert into notifications (recipient_id, kind, title, body, link)
    values (r.coach, 'reminder', 'Quote degli atleti',
      concat_ws(' ', case when r.late = 1 then 'Una quota è scaduta.' when r.late > 1 then r.late || ' quote sono scadute.' end,
        case when r.soon = 1 then 'Una quota scade nei prossimi giorni.' when r.soon > 1 then r.soon || ' quote scadono nei prossimi giorni.' end),
      '/quote');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.quote_promemoria(date), public.athlete_fees_dates() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('quote-promemoria'); exception when others then null; end;
    perform cron.schedule('quote-promemoria', '0 8 * * *', 'select public.quote_promemoria()');
  end if;
exception when others then
  raise notice 'Promemoria delle quote non programmato: %', sqlerrm;
end $$;

-- Passando un atleta a un altro coach, le quote ancora da pagare passano con lui; quelle pagate restano nello storico.
create or replace function public.master_move_link(link uuid, professional uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l care_links%rowtype;
  new_id uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into l from care_links where id = link for update;
  if not found then raise exception 'link_not_found'; end if;
  if l.professional_id = professional then return l.id; end if;
  new_id := public.master_link(l.athlete_id, professional, l.modules, l.studio_id);
  update care_links set status = 'ended', ended_at = now() where id = l.id;
  update athlete_fees set care_link_id = new_id where care_link_id = l.id and paid_on is null;
  return new_id;
end;
$$;
