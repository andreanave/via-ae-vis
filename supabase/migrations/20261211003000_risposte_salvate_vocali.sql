-- Nave 11/12: risposte salvate del coach (chat, commenti ai check-in, note da rispondere) e messaggi vocali in chat.

-- ---------------------------------------------------------------- Risposte salvate
-- Testi pronti del professionista. {nome} nel testo diventa il nome (o soprannome) dell'atleta quando lo si usa.
-- Sono solo di chi le scrive: nessun altro le legge, nemmeno gli atleti.
create table public.saved_replies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default '' check (length(title) <= 80),
  body text not null check (length(trim(body)) > 0 and length(body) <= 2000),
  uses int not null default 0 check (uses >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_replies_owner on public.saved_replies (owner_id, uses desc, created_at desc);
alter table public.saved_replies enable row level security;

-- Solo i professionisti ne hanno (l'atleta non scrive commenti ai check-in e in chat basta la tastiera).
create policy saved_replies_read on public.saved_replies for select to authenticated
  using (owner_id = auth.uid());
create policy saved_replies_insert on public.saved_replies for insert to authenticated
  with check (owner_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'professional'));
create policy saved_replies_update on public.saved_replies for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy saved_replies_delete on public.saved_replies for delete to authenticated
  using (owner_id = auth.uid());
grant select, insert, delete on public.saved_replies to authenticated;
grant update (title, body, uses, updated_at) on public.saved_replies to authenticated;

-- ---------------------------------------------------------------- Vocali in chat
-- Il file sta nel bucket privato chat-audio, percorso {care_link_id}/{message_id}.{estensione}.
-- Il testo del messaggio resta ("Messaggio vocale · 0:12"): lo usano notifiche, citazioni e lo specchio Telegram.
alter table public.messages add column audio_path text check (audio_path is null or length(audio_path) <= 200);
alter table public.messages add column audio_seconds int check (audio_seconds is null or audio_seconds between 1 and 300);

-- Il vocale deve stare nella cartella della propria conversazione, col nome del messaggio, e non si programma.
create or replace function public.message_audio_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.audio_path is null then return new; end if;
  if new.audio_path !~ ('^' || new.care_link_id::text || '/' || new.id::text || '\.(webm|mp4|m4a|ogg|aac)$') then
    raise exception 'audio_path must be {care_link_id}/{message_id}.ext';
  end if;
  if new.audio_seconds is null then raise exception 'audio_seconds required'; end if;
  if new.kind <> 'chat' then raise exception 'a voice message cannot be a post'; end if;
  if new.created_at > now() + interval '1 minute' then raise exception 'a voice message cannot be scheduled'; end if;
  return new;
end;
$$;
revoke execute on function public.message_audio_check() from public, anon, authenticated;
-- Dopo messages_time (che porta l'ora programmata), così created_at è già quella vera.
create trigger messages_zz_audio_check before insert on public.messages for each row execute function public.message_audio_check();

insert into storage.buckets (id, name, public) values ('chat-audio', 'chat-audio', false)
on conflict (id) do nothing;
-- In Supabase: al massimo 5 MB e solo file audio (il banco di prova non ha queste colonne).
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set file_size_limit = 5242880,
      allowed_mime_types = array['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/mpeg', 'audio/ogg', 'audio/aac']
      where id = 'chat-audio'$q$;
  end if;
end $$;

-- La conversazione di un percorso del bucket, se è un uuid valido (altrimenti nessuna).
create or replace function public.chat_audio_link(object_name text) returns uuid
language plpgsql immutable as $$
declare first text := (storage.foldername(object_name))[1];
begin
  if first ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return first::uuid; end if;
  return null;
end;
$$;
grant execute on function public.chat_audio_link(text) to authenticated;

-- Ascoltano le due parti della conversazione e il master (assistenza in sola lettura).
create policy chat_audio_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-audio' and (public.link_party(public.chat_audio_link(name)) or public.is_master()));
-- Carica solo chi è nella conversazione, se è attiva.
create policy chat_audio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-audio' and public.link_party(public.chat_audio_link(name))
    and exists (select 1 from public.care_links l where l.id = public.chat_audio_link(name) and l.status = 'active'));
-- Cancella solo chi l'ha caricato (un invio fallito a metà).
create policy chat_audio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-audio' and owner = auth.uid());

-- ---------------------------------------------------------------- Reazioni rapide
-- Una reazione per persona per messaggio (come le reazioni di iMessage): toccandone un'altra si cambia.
create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  care_link_id uuid not null references public.care_links (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '💪', '🔥', '😂', '🙏')),
  created_at timestamptz not null default now(),
  primary key (message_id, profile_id)
);
create index message_reactions_link on public.message_reactions (care_link_id);
create index message_reactions_profile on public.message_reactions (profile_id);
alter table public.message_reactions enable row level security;

-- Il messaggio deve essere della conversazione indicata e già partito (niente reazioni ai programmati).
create or replace function public.reaction_target_ok(msg uuid, link uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from messages m where m.id = msg and m.care_link_id = link and m.created_at <= now());
$$;
revoke execute on function public.reaction_target_ok(uuid, uuid) from public, anon;
grant execute on function public.reaction_target_ok(uuid, uuid) to authenticated;

create policy message_reactions_read on public.message_reactions for select to authenticated
  using (public.link_party(care_link_id) or public.is_master());
create policy message_reactions_insert on public.message_reactions for insert to authenticated
  with check (profile_id = auth.uid() and public.link_party(care_link_id) and public.reaction_target_ok(message_id, care_link_id)
    and exists (select 1 from public.care_links l where l.id = care_link_id and l.status = 'active'));
create policy message_reactions_update on public.message_reactions for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy message_reactions_delete on public.message_reactions for delete to authenticated
  using (profile_id = auth.uid());
grant select, insert, delete on public.message_reactions to authenticated;
grant update (emoji) on public.message_reactions to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
