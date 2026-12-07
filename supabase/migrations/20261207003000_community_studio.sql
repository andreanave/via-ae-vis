-- Community dello studio (Nave 7/12): un canale dove le persone dello stesso studio/palestra
-- condividono messaggi, foto, commenti e risultati. Il coach la accende atleta per atleta:
--   off   = l'atleta non vede la community (predefinito: nessuno entra senza il coach)
--   feed  = l'atleta legge e scrive nella bacheca dello studio
--   chat  = come feed, e in più scrive in privato agli altri atleti dello studio con la chat accesa
-- I professionisti dello studio (studio_members) sono sempre dentro e moderano la bacheca.
-- Lo studio di un collegamento è care_links.studio_id o, se manca, lo studio del coach.
-- Pensata per allargarsi in seguito (più gruppi, community tra studi): la chiave resta lo studio.

alter table public.care_links add column community text not null default 'off'
  check (community in ('off', 'feed', 'chat'));

-- ---------------------------------------------------------------- Chi è dentro
create or replace function public.link_studio(link_studio uuid, professional uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(link_studio, public.studio_of(professional));
$$;

-- Livello di una persona nella community di uno studio: staff, chat, feed o null (fuori).
create or replace function public.community_level(studio uuid, who uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from studio_members m join profiles p on p.id = m.profile_id
                 where m.studio_id = studio and m.profile_id = who and p.role = 'professional') then 'staff'
    when exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active' and l.community = 'chat'
                 and public.link_studio(l.studio_id, l.professional_id) = studio) then 'chat'
    when exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active' and l.community = 'feed'
                 and public.link_studio(l.studio_id, l.professional_id) = studio) then 'feed'
  end;
$$;

create or replace function public.in_community(studio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.community_level(studio, auth.uid()) is not null;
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
      select l.athlete_id from care_links l where l.status = 'active' and l.community <> 'off'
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

-- Chat privata tra due atleti dello stesso studio, entrambi con la chat accesa.
create table public.community_messages (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) > 0 and length(body) <= 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index community_messages_pair on public.community_messages (studio_id, least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index community_messages_inbox on public.community_messages (recipient_id, created_at desc);

create or replace function public.community_post_studio(post uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select studio_id from community_posts where id = post;
$$;

alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_cheers enable row level security;
alter table public.community_messages enable row level security;

-- Post: li legge chi è nella community (e il master). Scrive solo a proprio nome; la foto deve stare
-- nella propria cartella dello studio. Cancella l'autore o lo staff dello studio. Solo lo staff fissa in alto.
create policy community_posts_read on public.community_posts for select to authenticated
  using (public.in_community(studio_id) or public.is_master());
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check (author_id = auth.uid() and public.in_community(studio_id) and not pinned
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

-- Chat tra atleti: la leggono le due persone (e il master, per assistenza in sola lettura).
-- Si scrive solo se entrambi hanno la chat accesa nello stesso studio; se il coach la spegne, la chat si ferma.
create policy community_messages_read on public.community_messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_master());
create policy community_messages_insert on public.community_messages for insert to authenticated
  with check (sender_id = auth.uid()
    and public.community_level(studio_id, auth.uid()) = 'chat'
    and public.community_level(studio_id, recipient_id) = 'chat');
create policy community_messages_mark_read on public.community_messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
grant select, insert on public.community_messages to authenticated;
grant update (read_at) on public.community_messages to authenticated;

-- ---------------------------------------------------------------- Foto
-- Bucket privato, percorso {studio}/{autore}/{file}. Le vede chi è nella community dello studio.
insert into storage.buckets (id, name, public) values ('community', 'community', false)
on conflict (id) do nothing;

create policy community_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'community' and (public.in_community(((storage.foldername(name))[1])::uuid) or public.is_master()));
create policy community_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'community' and (storage.foldername(name))[2] = auth.uid()::text
    and public.in_community(((storage.foldername(name))[1])::uuid));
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
    perform public.notify(p.author_id, 'community', public.community_name(new.author_id) || ' ha commentato il tuo post',
      new.body, '/community?post=' || p.id);
  end if;
  return new;
end;
$$;
create trigger community_comment_notify after insert on public.community_comments
  for each row execute function public.on_community_comment();

-- Messaggio privato: una sola notifica non letta per conversazione, come la chat con il coach.
create or replace function public.on_community_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare l text := '/community/chat/' || new.sender_id;
begin
  delete from notifications where recipient_id = new.recipient_id and kind = 'community' and read_at is null and link = l;
  perform public.notify(new.recipient_id, 'community', public.community_name(new.sender_id), new.body, l);
  return new;
end;
$$;
create trigger community_message_notify after insert on public.community_messages
  for each row execute function public.on_community_message();

revoke execute on function public.on_community_comment(), public.on_community_message() from public, anon, authenticated;
revoke execute on function public.link_studio(uuid, uuid), public.community_level(uuid, uuid),
  public.community_post_studio(uuid), public.community_name(uuid) from public, anon;
revoke execute on function public.in_community(uuid), public.is_community_staff(uuid),
  public.my_communities(), public.community_members(uuid) from public, anon;
grant execute on function public.link_studio(uuid, uuid), public.community_level(uuid, uuid),
  public.community_post_studio(uuid), public.in_community(uuid), public.is_community_staff(uuid),
  public.my_communities(), public.community_members(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.community_posts, public.community_comments, public.community_messages;
  end if;
end;
$$;
