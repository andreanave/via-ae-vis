-- Foto profilo (Nave 12/12): ognuno può mettere la propria foto; la vedono la persona stessa, chi ha con lei
-- un collegamento attivo (il coach vede l'atleta e l'atleta il coach) e il master.
-- Nel profilo resta solo il percorso del file nel bucket privato "avatars": {persona}/{nome}.jpg.
alter table public.profiles add column if not exists avatar_path text
  check (avatar_path is null or (avatar_path like id::text || '/%' and char_length(avatar_path) <= 120));
grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false)
on conflict (id) do nothing;

-- Cartella = id della persona. La lettura vale per sé, per chi si segue o ci segue, per il master.
create or replace function public.can_see_avatar(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select folder = auth.uid()::text
    or public.is_master()
    or (folder ~ '^[0-9a-f-]{36}$' and public.shares_care_link(folder::uuid));
$$;
revoke all on function public.can_see_avatar(text) from public, anon;
grant execute on function public.can_see_avatar(text) to authenticated;

create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.can_see_avatar((storage.foldername(name))[1]));
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
