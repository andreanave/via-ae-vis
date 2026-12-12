-- Nono giro di Nave (11/12): sondaggi del coach nella community dello studio, con le risposte a un tocco.
-- Il sondaggio è un post (kind = 'poll'): il testo è la domanda, le scelte stanno in poll_options (da 2 a 6).
-- Lo crea solo lo staff dello studio. Gli atleti vedono solo il proprio voto e i totali; lo staff vede chi ha votato cosa.

alter table public.community_posts drop constraint if exists community_posts_kind_check;
alter table public.community_posts add constraint community_posts_kind_check check (kind in ('post', 'result', 'poll'));
alter table public.community_posts add column if not exists poll_options text[];
alter table public.community_posts add column if not exists poll_multi boolean not null default false;
alter table public.community_posts add column if not exists poll_closes_at timestamptz;
alter table public.community_posts add constraint community_posts_poll_check check (
  (kind = 'poll') = (poll_options is not null)
  and (poll_options is null or (cardinality(poll_options) between 2 and 6 and length(trim(body)) > 0)));

-- Le risposte non possono essere vuote né troppo lunghe (un check non può guardare dentro l'elenco).
create or replace function public.community_poll_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.poll_options is not null and exists (select 1 from unnest(new.poll_options) o where length(trim(coalesce(o, ''))) = 0 or length(o) > 120) then
    raise exception 'Ogni risposta del sondaggio va scritta (al massimo 120 caratteri).';
  end if;
  return new;
end;
$$;
create trigger community_poll_guard before insert or update on public.community_posts
  for each row execute function public.community_poll_guard();
revoke execute on function public.community_poll_guard() from public, anon, authenticated;

-- Solo lo staff pubblica sondaggi (stessa regola dei post, più questa).
drop policy if exists community_posts_insert on public.community_posts;
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check (author_id = auth.uid() and public.can_community_post(studio_id) and not pinned
    and (kind <> 'poll' or public.is_community_staff(studio_id))
    and (photo_path is null or photo_path like studio_id::text || '/' || auth.uid()::text || '/%'));

-- Lo staff può chiudere il sondaggio.
grant update (poll_closes_at) on public.community_posts to authenticated;

create table public.community_poll_votes (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  option int not null check (option between 0 and 5),
  created_at timestamptz not null default now(),
  primary key (post_id, profile_id, option)
);
create index community_poll_votes_profile on public.community_poll_votes (profile_id);
alter table public.community_poll_votes enable row level security;

create or replace function public.poll_open(post uuid, opt int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_posts p where p.id = post and p.kind = 'poll'
    and opt < cardinality(p.poll_options) and (p.poll_closes_at is null or p.poll_closes_at > now()));
$$;

-- Ognuno vede i propri voti; lo staff dello studio e il master li vedono tutti.
create policy community_poll_votes_read on public.community_poll_votes for select to authenticated
  using (profile_id = auth.uid() or public.is_community_staff(public.community_post_studio(post_id)) or public.is_master());
create policy community_poll_votes_insert on public.community_poll_votes for insert to authenticated
  with check (profile_id = auth.uid() and public.in_community(public.community_post_studio(post_id)) and public.poll_open(post_id, option));
create policy community_poll_votes_delete on public.community_poll_votes for delete to authenticated
  using (profile_id = auth.uid() and public.poll_open(post_id, option));
grant select, insert, delete on public.community_poll_votes to authenticated;

-- Una scelta sola: votando un'altra risposta, quella di prima si toglie.
create or replace function public.on_poll_vote() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (select poll_multi from community_posts where id = new.post_id) then
    delete from community_poll_votes where post_id = new.post_id and profile_id = new.profile_id and option <> new.option;
  end if;
  return new;
end;
$$;
create trigger community_poll_vote_single before insert on public.community_poll_votes
  for each row execute function public.on_poll_vote();
revoke execute on function public.on_poll_vote() from public, anon, authenticated;

-- Totali per risposta, a chi è nella community (gli atleti non vedono chi ha votato cosa).
create or replace function public.community_poll_results(posts uuid[])
returns table (post_id uuid, option int, votes int)
language sql stable security definer set search_path = public as $$
  select v.post_id, v.option, count(*)::int
  from community_poll_votes v
  where v.post_id = any(posts)
    and (public.in_community(public.community_post_studio(v.post_id)) or public.is_master())
  group by v.post_id, v.option;
$$;
revoke all on function public.community_poll_results(uuid[]), public.poll_open(uuid, int) from public, anon;
grant execute on function public.community_poll_results(uuid[]), public.poll_open(uuid, int) to authenticated;

-- La notifica del nuovo post dice che è un sondaggio.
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
      coalesce(s, 'Community') || case when new.kind = 'result' then ' · nuovo risultato'
        when new.kind = 'poll' then ' · sondaggio' else ' · nuovo post' end,
      coalesce(nullif(new.body, ''), 'Nuova foto'), '/community?post=' || new.id);
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_community_post() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.community_poll_votes;
  end if;
end;
$$;
