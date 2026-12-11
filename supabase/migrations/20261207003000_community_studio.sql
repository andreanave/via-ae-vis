-- Community dello studio (Nave 7/12): il canale dello studio/palestra. I professionisti dello studio
-- (studio_members) pubblicano messaggi, foto e risultati per tutti gli iscritti; gli atleti iscritti
-- leggono, commentano e mettono 💪. Niente chat privata tra atleti (Nave 7/12 sera).
-- Il coach decide atleta per atleta (care_links.community):
--   off  = non iscritto (predefinito)
--   on   = iscritto: legge, commenta, mette 💪
--   post = iscritto e può anche pubblicare i propri post (che ricevono commenti)
-- Lo studio di un collegamento è care_links.studio_id o, se manca, lo studio del coach.
-- Pensata per allargarsi in seguito (più gruppi, community tra studi): la chiave resta lo studio.

alter table public.care_links add column community text not null default 'off'
  check (community in ('off', 'on', 'post'));

-- ---------------------------------------------------------------- Chi è dentro
create or replace function public.link_studio(link_studio uuid, professional uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(link_studio, public.studio_of(professional));
$$;

-- Livello di una persona nella community di uno studio: staff, poster, member o null (fuori).
create or replace function public.community_level(studio uuid, who uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from studio_members m join profiles p on p.id = m.profile_id
                 where m.studio_id = studio and m.profile_id = who and p.role = 'professional') then 'staff'
    when exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active' and l.community = 'post'
                 and public.link_studio(l.studio_id, l.professional_id) = studio) then 'poster'
    when exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active' and l.community = 'on'
                 and public.link_studio(l.studio_id, l.professional_id) = studio) then 'member'
  end;
$$;

create or replace function public.in_community(studio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.community_level(studio, auth.uid()) is not null;
$$;

-- Chi può pubblicare: lo staff e gli atleti a cui il coach l'ha concesso.
create or replace function public.can_community_post(studio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.community_level(studio, auth.uid()) in ('staff', 'poster');
$$;

create or replace function public.is_community_staff(studio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.community_level(studio, auth.uid()) = 'staff';
$$;

-- Le community a cui partecipo, con il mio livello.
create or replace function public.my_communities()
returns table (studio_id uuid, name text, level text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, public.community_level(s.id, auth.uid())
  from studios s
  where public.community_level(s.id, auth.uid()) is not null
  order by s.name;
$$;

-- Le persone della community (nome visibile e livello): solo a chi è dentro, o al master.
-- È l'unico modo in cui un atleta vede il nome di un altro atleta.
create or replace function public.community_members(studio uuid)
returns table (profile_id uuid, full_name text, nickname text, level text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.nickname, public.community_level(studio, p.id)
  from profiles p
  where (public.in_community(studio) or public.is_master())
    and p.id in (
      select m.profile_id from studio_members m where m.studio_id = studio
      union
      select l.athlete_id from care_links l where l.status = 'active' and l.community in ('on', 'post')
        and public.link_studio(l.studio_id, l.professional_id) = studio)
    and public.community_level(studio, p.id) is not null
  order by public.community_level(studio, p.id) = 'staff' desc, coalesce(nullif(p.nickname, ''), p.full_name);
$$;

-- ---------------------------------------------------------------- Bacheca
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'post' check (kind in ('post', 'result')),
  body text not null default '' check (length(body) <= 4000),
  photo_path text check (photo_path is null or length(photo_path) <= 300),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  check (length(trim(body)) > 0 or photo_path is not null)
);
create index community_posts_feed on public.community_posts (studio_id, created_at desc);

create table public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) > 0 and length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index community_comments_post on public.community_comments (post_id, created_at);

-- Un "forza" (💪) per persona e post.
create table public.community_cheers (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create or replace function public.community_post_studio(post uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select studio_id from community_posts where id = post;
$$;

alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_cheers enable row level security;

-- Post: li legge chi è nella community (e il master). Pubblica lo staff e chi ha il permesso, a proprio nome;
-- la foto deve stare nella propria cartella dello studio. Cancella l'autore o lo staff; fissa in alto lo staff.
create policy community_posts_read on public.community_posts for select to authenticated
  using (public.in_community(studio_id) or public.is_master());
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check (author_id = auth.uid() and public.can_community_post(studio_id) and not pinned
    and (photo_path is null or photo_path like studio_id::text || '/' || auth.uid()::text || '/%'));
create policy community_posts_pin on public.community_posts for update to authenticated
  using (public.is_community_staff(studio_id)) with check (public.is_community_staff(studio_id));
create policy community_posts_delete on public.community_posts for delete to authenticated
  using ((author_id = auth.uid() and public.in_community(studio_id)) or public.is_community_staff(studio_id));
grant select, insert, delete on public.community_posts to authenticated;
grant update (pinned) on public.community_posts to authenticated;

create policy community_comments_read on public.community_comments for select to authenticated
  using (public.in_community(public.community_post_studio(post_id)) or public.is_master());
create policy community_comments_insert on public.community_comments for insert to authenticated
  with check (author_id = auth.uid() and public.in_community(public.community_post_studio(post_id)));
create policy community_comments_delete on public.community_comments for delete to authenticated
  using ((author_id = auth.uid() and public.in_community(public.community_post_studio(post_id)))
    or public.is_community_staff(public.community_post_studio(post_id)));
grant select, insert, delete on public.community_comments to authenticated;

create policy community_cheers_read on public.community_cheers for select to authenticated
  using (public.in_community(public.community_post_studio(post_id)) or public.is_master());
create policy community_cheers_insert on public.community_cheers for insert to authenticated
  with check (profile_id = auth.uid() and public.in_community(public.community_post_studio(post_id)));
create policy community_cheers_delete on public.community_cheers for delete to authenticated
  using (profile_id = auth.uid());
grant select, insert, delete on public.community_cheers to authenticated;

-- ---------------------------------------------------------------- Foto
-- Bucket privato, percorso {studio}/{autore}/{file}. Le vede chi è nella community; le carica chi può pubblicare.
insert into storage.buckets (id, name, public) values ('community', 'community', false)
on conflict (id) do nothing;

create policy community_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'community' and (public.in_community(((storage.foldername(name))[1])::uuid) or public.is_master()));
create policy community_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'community' and (storage.foldername(name))[2] = auth.uid()::text
    and public.can_community_post(((storage.foldername(name))[1])::uuid));
create policy community_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'community' and ((storage.foldername(name))[2] = auth.uid()::text
    or public.is_community_staff(((storage.foldername(name))[1])::uuid)));

-- ---------------------------------------------------------------- Notifiche
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'weekly_confirmed', 'checkin_comment', 'program_active', 'meal_note', 'appointment', 'community'));

create or replace function public.community_name(who uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(nickname), ''), nullif(full_name, ''), 'Qualcuno') from profiles where id = who;
$$;

-- Commento: avvisa l'autore del post (se è ancora nella community e non è lui a commentare).
create or replace function public.on_community_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare p community_posts%rowtype;
begin
  select * into p from community_posts where id = new.post_id;
  if p.author_id <> new.author_id and public.community_level(p.studio_id, p.author_id) is not null then
    delete from notifications where recipient_id = p.author_id and kind = 'community' and read_at is null
      and link = '/community?post=' || p.id and title like '%commentato%';
    perform public.notify(p.author_id, 'community', public.community_name(new.author_id) || ' ha commentato il tuo post',
      new.body, '/community?post=' || p.id);
  end if;
  return new;
end;
$$;
create trigger community_comment_notify after insert on public.community_comments
  for each row execute function public.on_community_comment();

-- Nuovo post dello studio: avvisa tutti gli iscritti (tranne chi lo pubblica).
create or replace function public.on_community_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; s text;
begin
  select name into s from studios where id = new.studio_id;
  for m in
    select distinct x.id from (
      select profile_id as id from studio_members where studio_id = new.studio_id
      union
      select l.athlete_id from care_links l where l.status = 'active' and l.community in ('on', 'post')
        and public.link_studio(l.studio_id, l.professional_id) = new.studio_id) x
    where x.id <> new.author_id and public.community_level(new.studio_id, x.id) is not null
  loop
    perform public.notify(m.id, 'community',
      coalesce(s, 'Community') || case when new.kind = 'result' then ' · nuovo risultato' else ' · nuovo post' end,
      coalesce(nullif(new.body, ''), 'Nuova foto'), '/community?post=' || new.id);
  end loop;
  return new;
end;
$$;
create trigger community_post_notify after insert on public.community_posts
  for each row execute function public.on_community_post();

revoke execute on function public.on_community_comment(), public.on_community_post() from public, anon, authenticated;
revoke execute on function public.link_studio(uuid, uuid), public.community_level(uuid, uuid),
  public.community_post_studio(uuid), public.community_name(uuid) from public, anon;
revoke execute on function public.in_community(uuid), public.is_community_staff(uuid), public.can_community_post(uuid),
  public.my_communities(), public.community_members(uuid) from public, anon;
grant execute on function public.link_studio(uuid, uuid), public.community_level(uuid, uuid),
  public.community_post_studio(uuid), public.in_community(uuid), public.is_community_staff(uuid), public.can_community_post(uuid),
  public.my_communities(), public.community_members(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.community_posts, public.community_comments;
  end if;
end;
$$;
