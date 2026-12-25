-- Passaggio al dominio: dal vecchio indirizzo ogni persona va a quello del suo studio, perché ogni indirizzo è un'app
-- da installare a sé. Null = nessuno studio (o senza indirizzo): vale quello della piattaforma.
-- link = codice di un invito o di un link di attivazione, che si apre senza essere entrati. Senza, vale chi è entrato.
create or replace function public.moved_address(link uuid default null) returns text
language sql stable security definer set search_path = public as $$
  select s.address from studios s
  where s.suspended_at is null and s.id = case
    when link is null then (select b.studio_id from public.brand_for() b)
    else coalesce(
      (select b.studio_id from public.invite_brand(link) b),
      -- Stesso studio che mostra claim_preview.
      (select coalesce(
          (select coalesce(l.studio_id, public.studio_of(l.professional_id)) from care_links l
            where l.athlete_id = c.profile_id and l.status = 'active' order by l.started_at limit 1),
          public.studio_of(c.profile_id))
        from account_claims c where c.token_hash = public.claim_hash(link) and c.used_at is null and c.expires_at > now()))
  end;
$$;
revoke all on function public.moved_address(uuid) from public;
grant execute on function public.moved_address(uuid) to anon, authenticated;
