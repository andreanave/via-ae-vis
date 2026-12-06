-- "Porzione presa" atomica (revisione ChatGPT del 6/12): prima il telefono scriveva il totale (0 -> 1), e due
-- prelievi fatti insieme da due dispositivi ne contavano uno. Ora ogni tocco è un +1 o un -1 applicato dal
-- database, con un codice del tocco: ripetere lo stesso tocco (rete lenta, nuovo tentativo) conta una volta.
create table public.cooking_take_ops (
  op_id uuid primary key,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  log_id uuid not null references public.cooking_logs (id) on delete cascade,
  delta smallint not null check (delta in (-1, 1)),
  created_at timestamptz not null default now()
);
alter table public.cooking_take_ops enable row level security;
revoke all on public.cooking_take_ops from public, anon, authenticated;

create or replace function public.cooking_take(p_log uuid, p_delta int, p_op uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare l cooking_logs; k int;
begin
  if p_delta not in (-1, 1) or p_op is null then raise exception 'Tocco non valido'; end if;
  select * into l from cooking_logs where id = p_log and athlete_id = auth.uid() for update;
  if not found then raise exception 'Cottura non trovata'; end if;
  insert into cooking_take_ops (op_id, athlete_id, log_id, delta) values (p_op, auth.uid(), p_log, p_delta)
    on conflict (op_id) do nothing;
  get diagnostics k = row_count;
  if k = 0 then return l.portions_taken; end if; -- stesso tocco già contato
  update cooking_logs set portions_taken = greatest(0, least(portions, portions_taken + p_delta))
    where id = p_log returning portions_taken into k;
  delete from cooking_take_ops where athlete_id = auth.uid() and created_at < now() - interval '7 days';
  return k;
end;
$$;
revoke all on function public.cooking_take(uuid, int, uuid) from public, anon;
grant execute on function public.cooking_take(uuid, int, uuid) to authenticated;
