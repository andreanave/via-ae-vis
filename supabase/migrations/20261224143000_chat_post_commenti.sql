-- Nave 23/12: chat, post e commenti rifatti.
--  Chat: foto nei messaggi e nei post, modifica entro 15 minuti, elimina per tutti entro 24 ore.
--  Bacheca dello studio: più foto per post, modifica, pubblicazione programmata, reazioni scelte tra sei,
--  risposte ai commenti e «mi piace» sui commenti.
-- Nessun dato esistente cambia: solo colonne, tabelle e funzioni in più.

-- ================================================================ CHAT
-- Le foto stanno nel bucket privato chat-photos, percorso {conversazione}/{messaggio}/{n}.jpg.
-- body resta sempre scritto («📷 Foto» o «📷 didascalia»): lo usano notifiche, citazioni e gruppo Telegram,
-- dove quindi arriva solo il testo e mai la foto.
alter table public.messages add column if not exists photo_paths text[];
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;

create or replace function public.message_photos_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then new.edited_at := null; new.deleted_at := null; end if;
  if new.photo_paths is null then return new; end if;
  if cardinality(new.photo_paths) = 0 then new.photo_paths := null; return new; end if;
  if cardinality(new.photo_paths) > 6 then raise exception 'Al massimo 6 foto per messaggio.'; end if;
  if new.kind not in ('chat', 'post') or new.audio_path is not null then raise exception 'Qui non si possono mettere foto.'; end if;
  if exists (select 1 from unnest(new.photo_paths) p
    where p is null or p !~ ('^' || new.care_link_id::text || '/' || new.id::text || '/[0-9a-z-]{1,40}\.(jpg|jpeg|png|webp)$')) then
    raise exception 'photo_paths must be {care_link_id}/{message_id}/file';
  end if;
  return new;
end;
$$;
revoke execute on function public.message_photos_check() from public, anon, authenticated;
create trigger messages_zz_photos_check before insert on public.messages for each row execute function public.message_photos_check();

insert into storage.buckets (id, name, public) values ('chat-photos', 'chat-photos', false) on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'chat-photos'$q$;
  end if;
end $$;
-- Stesse regole dei vocali: vedono le due parti e il master, carica chi è nella conversazione attiva,
-- toglie il file solo chi l'ha caricato. chat_audio_link legge la conversazione dalla prima cartella.
create policy chat_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos' and (public.link_party(public.chat_audio_link(name)) or (select public.is_master())));
create policy chat_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-photos' and public.link_party(public.chat_audio_link(name))
    and exists (select 1 from public.care_links l where l.id = public.chat_audio_link(name) and l.status = 'active'));
create policy chat_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-photos' and owner = (select auth.uid()));

-- Il proprio messaggio, in una conversazione ancora attiva. I comunicati e i commenti del report restano com'erano.
create or replace function public.own_message(msg uuid) returns public.messages
language plpgsql stable security definer set search_path = public as $$
declare m messages%rowtype;
begin
  select x.* into m from messages x join care_links l on l.id = x.care_link_id and l.status = 'active'
    where x.id = msg and x.sender_id = auth.uid() and x.deleted_at is null
      and x.kind in ('chat', 'post') and x.checkin_comment_id is null;
  if m.id is null then raise exception 'Messaggio non trovato.'; end if;
  return m;
end;
$$;
revoke execute on function public.own_message(uuid) from public, anon, authenticated;

create or replace function public.edit_message(msg uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare m messages%rowtype; clean text := trim(coalesce(new_body, ''));
begin
  m := public.own_message(msg);
  if m.audio_path is not null then raise exception 'Un vocale non si modifica.'; end if;
  if m.created_at < now() - interval '15 minutes' then raise exception 'Un messaggio si modifica entro 15 minuti.'; end if;
  if clean = '' then raise exception 'Il messaggio è vuoto.'; end if;
  -- Un programmato non è ancora arrivato a nessuno: niente segno «modificato».
  update messages set body = clean, edited_at = case when created_at <= now() then now() end where id = msg;
  update notifications set body = left(clean, 200)
    where kind = 'message' and read_at is null and link = '/messaggi/' || m.care_link_id || '?m=' || msg;
end;
$$;

create or replace function public.delete_message(msg uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m messages%rowtype;
begin
  m := public.own_message(msg);
  if m.created_at > now() then delete from messages where id = msg; return; end if;
  if m.created_at < now() - interval '24 hours' then raise exception 'Un messaggio si elimina entro 24 ore.'; end if;
  update messages set body = 'Messaggio eliminato', deleted_at = now(), edited_at = null, photo_paths = null, audio_path = null,
    audio_seconds = null, context = null, pinned_at = null, pinned_by = null, is_request = false where id = msg;
  delete from message_reactions where message_id = msg;
  delete from telegram_outbox where message_id = msg and sent_at is null;
  delete from notifications where kind = 'message' and read_at is null and link = '/messaggi/' || m.care_link_id || '?m=' || msg;
end;
$$;
revoke execute on function public.edit_message(uuid, text), public.delete_message(uuid) from public, anon;
grant execute on function public.edit_message(uuid, text), public.delete_message(uuid) to authenticated;

-- ================================================================ BACHECA DELLO STUDIO
-- photo_path resta la prima foto (la usano le versioni dell'app ancora aperte); photo_paths le contiene tutte.
alter table public.community_posts add column if not exists photo_paths text[];
alter table public.community_posts add column if not exists edited_at timestamptz;
alter table public.community_comments add column if not exists reply_to uuid references public.community_comments (id) on delete set null;
alter table public.community_comments add column if not exists edited_at timestamptz;
create index if not exists community_comments_reply on public.community_comments (reply_to) where reply_to is not null;
alter table public.community_cheers add column if not exists emoji text not null default '💪';
alter table public.community_cheers add constraint community_cheers_emoji_check check (emoji in ('👍', '❤️', '💪', '🔥', '😂', '🙏'));

create or replace function public.community_post_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then new.edited_at := null; end if;
  if new.photo_paths is null then return new; end if;
  if cardinality(new.photo_paths) = 0 then new.photo_paths := null; return new; end if;
  if cardinality(new.photo_paths) > 6 then raise exception 'Al massimo 6 foto per post.'; end if;
  if exists (select 1 from unnest(new.photo_paths) p
    where p is null or length(p) > 300 or p not like new.studio_id::text || '/' || new.author_id::text || '/%') then
    raise exception 'Foto non valida.';
  end if;
  new.photo_path := new.photo_paths[1];
  return new;
end;
$$;
revoke execute on function public.community_post_check() from public, anon, authenticated;
create trigger community_posts_check before insert on public.community_posts for each row execute function public.community_post_check();

-- Pubblicazione programmata: come i messaggi, created_at nel futuro (al massimo 60 giorni), mai nel passato.
create trigger community_posts_time before insert on public.community_posts for each row execute function public.message_time();

-- Un post programmato lo vedono solo chi l'ha scritto e i coach dello studio (e il master).
create or replace function public.can_see_post(post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_posts p where p.id = post and public.in_community(p.studio_id)
    and (p.created_at <= now() or p.author_id = auth.uid() or public.is_community_staff(p.studio_id)));
$$;
revoke execute on function public.can_see_post(uuid) from public, anon;
grant execute on function public.can_see_post(uuid) to authenticated;

drop policy if exists community_posts_read on public.community_posts;
create policy community_posts_read on public.community_posts for select to authenticated
  using ((public.in_community(studio_id) and (created_at <= now() or author_id = (select auth.uid()) or public.is_community_staff(studio_id)))
    or (select public.is_master()));

drop policy if exists community_comments_insert on public.community_comments;
create policy community_comments_insert on public.community_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.can_see_post(post_id));
drop policy if exists community_cheers_insert on public.community_cheers;
create policy community_cheers_insert on public.community_cheers for insert to authenticated
  with check (profile_id = (select auth.uid()) and public.can_see_post(post_id));
-- Cambiare la propria reazione.
create policy community_cheers_update on public.community_cheers for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()) and public.can_see_post(post_id));
grant update (emoji) on public.community_cheers to authenticated;

-- Una risposta resta sotto lo stesso post e a un solo livello: la risposta a una risposta va sotto il commento di partenza.
create or replace function public.community_comment_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare p community_comments%rowtype;
begin
  if tg_op = 'INSERT' then new.edited_at := null; end if;
  if new.reply_to is null then return new; end if;
  select * into p from community_comments where id = new.reply_to;
  if p.id is null or p.post_id <> new.post_id then raise exception 'Commento non trovato.'; end if;
  return new;
end;
$$;
revoke execute on function public.community_comment_check() from public, anon, authenticated;
create trigger community_comments_check before insert on public.community_comments for each row execute function public.community_comment_check();

-- «Mi piace» sui commenti.
create table public.community_comment_likes (
  comment_id uuid not null references public.community_comments (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, profile_id)
);
create index community_comment_likes_profile on public.community_comment_likes (profile_id);
alter table public.community_comment_likes enable row level security;
create or replace function public.can_see_comment(comment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_comments c where c.id = comment and public.can_see_post(c.post_id));
$$;
revoke execute on function public.can_see_comment(uuid) from public, anon;
grant execute on function public.can_see_comment(uuid) to authenticated;
create policy community_comment_likes_read on public.community_comment_likes for select to authenticated
  using (public.can_see_comment(comment_id) or (select public.is_master()));
create policy community_comment_likes_insert on public.community_comment_likes for insert to authenticated
  with check (profile_id = (select auth.uid()) and public.can_see_comment(comment_id));
create policy community_comment_likes_delete on public.community_comment_likes for delete to authenticated
  using (profile_id = (select auth.uid()));
grant select, insert, delete on public.community_comment_likes to authenticated;

-- Correggere il proprio post o commento. La domanda di un sondaggio con dei voti non cambia più.
create or replace function public.community_edit_post(post uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare p community_posts%rowtype; clean text := trim(coalesce(new_body, ''));
begin
  select * into p from community_posts where id = post and author_id = auth.uid() and public.in_community(studio_id);
  if p.id is null then raise exception 'Post non trovato.'; end if;
  if clean = '' and p.photo_path is null then raise exception 'Il post è vuoto.'; end if;
  if p.kind = 'poll' and exists (select 1 from community_poll_votes v where v.post_id = p.id) then
    raise exception 'Il sondaggio ha già dei voti: la domanda non si cambia più.';
  end if;
  update community_posts set body = clean, edited_at = case when created_at <= now() then now() end where id = p.id;
  -- Solo l'avviso del post stesso, non quelli dei commenti (che hanno lo stesso link).
  update notifications set body = left(coalesce(nullif(clean, ''), 'Nuova foto'), 200)
    where kind = 'community' and read_at is null and link = '/community?post=' || p.id and title not like '%commentat%' and title not like '%risposto%';
end;
$$;

-- «Pubblica ora» su un post programmato: esce subito, con il suo avviso.
create or replace function public.community_publish_now(post uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p community_posts%rowtype;
begin
  select * into p from community_posts where id = post and created_at > now()
    and ((author_id = auth.uid() and public.can_community_post(studio_id)) or public.is_community_staff(studio_id));
  if p.id is null then raise exception 'Post non trovato.'; end if;
  update community_posts set created_at = now() where id = p.id;
  update notifications set created_at = now() where kind = 'community' and link = '/community?post=' || p.id and created_at > now();
end;
$$;

create or replace function public.community_edit_comment(comment uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare clean text := trim(coalesce(new_body, ''));
begin
  if clean = '' then raise exception 'Il commento è vuoto.'; end if;
  update community_comments set body = clean, edited_at = now()
    where id = comment and author_id = auth.uid() and public.can_see_post(post_id);
  if not found then raise exception 'Commento non trovato.'; end if;
end;
$$;
revoke execute on function public.community_edit_post(uuid, text), public.community_publish_now(uuid), public.community_edit_comment(uuid, text) from public, anon;
grant execute on function public.community_edit_post(uuid, text), public.community_publish_now(uuid), public.community_edit_comment(uuid, text) to authenticated;

-- ---------------------------------------------------------------- Notifiche
-- Commento: avvisa l'autore del post e, se è una risposta, chi aveva scritto il commento. Una volta sola a testa.
create or replace function public.on_community_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare p community_posts%rowtype; parent uuid; l text;
begin
  select * into p from community_posts where id = new.post_id;
  l := '/community?post=' || p.id;
  select author_id into parent from community_comments where id = new.reply_to;
  if parent is not null and parent <> new.author_id and public.community_level(p.studio_id, parent) is not null then
    delete from notifications where recipient_id = parent and kind = 'community' and read_at is null and link = l and title like '%risposto%';
    perform public.notify(parent, 'community', public.community_name(new.author_id) || ' ha risposto al tuo commento', new.body, l);
  end if;
  if p.author_id <> new.author_id and p.author_id is distinct from parent and public.community_level(p.studio_id, p.author_id) is not null then
    delete from notifications where recipient_id = p.author_id and kind = 'community' and read_at is null and link = l and title like '%commentato%';
    perform public.notify(p.author_id, 'community', public.community_name(new.author_id) || ' ha commentato il tuo post', new.body, l);
  end if;
  return new;
end;
$$;

-- Come la versione dei sondaggi (20261211018000), ma l'avviso nasce all'ora del post: per un programmato resta nascosto fino ad allora.
create or replace function public.on_community_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select name into s from studios where id = new.studio_id;
  insert into notifications (recipient_id, kind, title, body, link, created_at)
  select x.id, 'community',
    coalesce(s, 'Community') || case when new.kind = 'result' then ' · nuovo risultato'
      when new.kind = 'poll' then ' · sondaggio' else ' · nuovo post' end,
    left(coalesce(nullif(new.body, ''), 'Nuova foto'), 200), '/community?post=' || new.id, new.created_at
  from (
    select profile_id as id from studio_members where studio_id = new.studio_id
    union
    select l.athlete_id from care_links l where l.status = 'active' and l.community in ('on', 'post')
      and public.link_studio(l.studio_id, l.professional_id) = new.studio_id) x
  where x.id <> new.author_id and public.community_level(new.studio_id, x.id) is not null;
  return new;
end;
$$;

-- Eliminando un post spariscono anche i suoi avvisi non letti (o non ancora usciti).
create or replace function public.on_community_post_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where kind = 'community' and read_at is null and link = '/community?post=' || old.id;
  return old;
end;
$$;
create trigger community_post_delete after delete on public.community_posts for each row execute function public.on_community_post_delete();
revoke execute on function public.on_community_comment(), public.on_community_post(), public.on_community_post_delete() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.community_cheers, public.community_comment_likes;
  end if;
end;
$$;
