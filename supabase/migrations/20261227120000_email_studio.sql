-- E-mail di accesso a nome dello studio (Nave 26/12): conferma, password e cambio e-mail arrivano da «Vis Æ Vis»
-- o dallo studio della persona, da PhysioGraph per chi non ha uno studio. Le manda la edge function «posta».

-- Studio di una persona, stessa regola per il marchio nell'app e nelle e-mail. Autonomo senza coach: nessuno.
create or replace function public.person_studio(who uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from solo_athletes a where a.athlete_id = who and a.active)
      and not exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active') then null
    else coalesce(public.studio_of(who),
      (select coalesce(l.studio_id, public.studio_of(l.professional_id))
        from care_links l where l.athlete_id = who and l.status = 'active'
          and coalesce(l.studio_id, public.studio_of(l.professional_id)) is not null
        order by ('training' = any (l.modules)) desc, l.started_at limit 1)) end;
$$;

create or replace function public.brand_for(target uuid default null)
returns table (studio_id uuid, brand_name text, tagline text, accent text, logo_light_url text, logo_dark_url text, icon_url text)
language plpgsql stable security definer set search_path = public as $$
declare who uuid := coalesce(target, auth.uid());
begin
  if who is null or (who <> auth.uid() and not public.is_master()) then return; end if;
  return query select * from public.studio_brand(public.person_studio(who));
end;
$$;

-- Marchio con cui scrivere a una persona. Chi si sta iscrivendo non ha ancora legami: vale lo studio che l'ha invitato,
-- dal codice nel link (gli inviti aperti non hanno e-mail) o dall'invito in attesa per quell'indirizzo.
-- Chi apre uno studio nuovo è invitato da PhysioGraph (Nave 26/12): il nome dello studio vale da quando c'è già qualcuno.
create or replace function public.mail_brand(p_user uuid, p_invite uuid default null)
returns table (brand_name text, accent text, logo_url text)
language plpgsql stable security definer set search_path = public as $$
declare
  s uuid := public.person_studio(p_user);
  opening boolean;
begin
  if s is null and not exists (select 1 from solo_athletes a where a.athlete_id = p_user and a.active) then
    select coalesce(i.studio_id, public.studio_of(i.invited_by)),
        i.kind = 'professional' and not exists (select 1 from studio_members m where m.studio_id = i.studio_id)
      into s, opening from invites i
    where i.accepted_at is null and i.expires_at > now()
      and (i.token = p_invite or (i.email <> '' and lower(i.email) = (select lower(u.email) from auth.users u where u.id = p_user)))
    order by (i.token = p_invite) desc nulls last, i.created_at desc limit 1;
    if opening then s := null; end if;
  end if;
  return query select b.brand_name, b.accent, b.logo_light_url from public.studio_brand(s) b;
end;
$$;

revoke all on function public.person_studio(uuid), public.mail_brand(uuid, uuid) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.mail_brand(uuid, uuid) to service_role;
  end if;
end $$;
