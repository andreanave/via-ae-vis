-- Riepilogo del coach su misura (Nave 13/12): il coach sceglie cosa lo fa avvisare (pasti, sedute saltate, giorni
-- spostati, peso) e da quanti kg di differenza di peso. Le regole stanno in profiles.coach_prefs->'digestRules';
-- senza regole valgono quelle di prima (tutto acceso, 1 kg).
create or replace function public.digest_rule(coach uuid, rule text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (p.coach_prefs->'digestRules'->>rule)::boolean from profiles p
    where p.id = coach and jsonb_typeof(p.coach_prefs->'digestRules'->rule) = 'boolean'), true);
$$;
revoke all on function public.digest_rule(uuid, text) from public, anon, authenticated;

create or replace function public.digest_weight_kg(coach uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select least(greatest((p.coach_prefs->'digestRules'->>'weightKg')::numeric, 0.1), 20) from profiles p
    where p.id = coach and jsonb_typeof(p.coach_prefs->'digestRules'->'weightKg') = 'number'), 1);
$$;
revoke all on function public.digest_weight_kg(uuid) from public, anon, authenticated;

create or replace function public.digest_athletes(coach uuid, dal date) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct l.athlete_id)::int
  from care_links l
  where l.professional_id = coach and l.status = 'active' and (
    (digest_rule(coach, 'meal') and exists (select 1 from meal_logs m where m.athlete_id = l.athlete_id and m.day >= dal and m.kind = 'meal'
      and (m.status = 'skipped' or exists (select 1 from jsonb_each(m.choices) c
        where c.key like '@%' or (jsonb_typeof(c.value) = 'object' and c.value ? 'custom')))))
    or (digest_rule(coach, 'workout') and exists (select 1 from workout_logs w where w.athlete_id = l.athlete_id and w.performed_on >= dal and w.status = 'skipped'))
    or (digest_rule(coach, 'move') and exists (select 1 from schedule_overrides o where o.athlete_id = l.athlete_id and o.day >= dal))
    or (digest_rule(coach, 'weight') and exists (select 1 from daily_entries e where e.athlete_id = l.athlete_id and e.day >= dal and weight_of(e."values") is not null
      and abs(weight_of(e."values") - coalesce((select weight_of(p."values") from daily_entries p
        where p.athlete_id = l.athlete_id and p.day < dal and weight_of(p."values") is not null order by p.day desc limit 1),
        weight_of(e."values"))) >= digest_weight_kg(coach)))
  );
$$;
revoke all on function public.digest_athletes(uuid, date) from public, anon, authenticated;
