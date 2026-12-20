-- Post del report su qualsiasi casella (Nave 20/12: «da una parte riesco a creare il commento e nell'altro modo no»).
-- Prima un commento del report doveva appoggiarsi al resoconto settimanale dell'atleta (weekly_checkins): se
-- l'atleta non l'aveva ancora iniziato (es. la colonna «Questa») il coach poteva scrivere solo l'appunto privato.
-- Ora il commento porta atleta e settimana: il resoconto, se c'è, resta collegato, ma non serve più.

alter table public.checkin_comments add column if not exists athlete_id uuid references public.profiles (id) on delete cascade;
alter table public.checkin_comments add column if not exists week_end date;

update public.checkin_comments c set athlete_id = w.athlete_id, week_end = w.week_end
  from public.weekly_checkins w where w.id = c.weekly_checkin_id and (c.athlete_id is null or c.week_end is null);

alter table public.checkin_comments alter column athlete_id set not null;
alter table public.checkin_comments alter column week_end set not null;
alter table public.checkin_comments alter column weekly_checkin_id drop not null;
create index if not exists checkin_comments_athlete_week on public.checkin_comments (athlete_id, week_end, created_at);

-- Coerenza prima del controllo delle regole: una risposta eredita atleta, settimana e voce dal post;
-- un commento con il resoconto prende atleta e settimana da lì; senza, si aggancia al resoconto se esiste.
create or replace function public.checkin_comment_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare p checkin_comments%rowtype; w weekly_checkins%rowtype;
begin
  if new.reply_to is not null then
    select * into p from checkin_comments where id = new.reply_to;
    if not found then raise exception 'Commento non trovato.'; end if;
    new.athlete_id := p.athlete_id; new.week_end := p.week_end; new.field_key := p.field_key;
    new.weekly_checkin_id := p.weekly_checkin_id;
  elsif new.weekly_checkin_id is not null then
    select * into w from weekly_checkins where id = new.weekly_checkin_id;
    new.athlete_id := w.athlete_id; new.week_end := w.week_end;
  end if;
  if new.weekly_checkin_id is null and new.athlete_id is not null then
    select id into new.weekly_checkin_id from weekly_checkins where athlete_id = new.athlete_id and week_end = new.week_end;
  end if;
  return new;
end;
$$;
drop trigger if exists checkin_comment_fill on public.checkin_comments;
create trigger checkin_comment_fill before insert on public.checkin_comments
  for each row execute function public.checkin_comment_fill();

-- Quando l'atleta inizia il resoconto, i post già scritti su quella settimana gli si agganciano.
create or replace function public.weekly_attach_comments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update checkin_comments set weekly_checkin_id = new.id
    where athlete_id = new.athlete_id and week_end = new.week_end and weekly_checkin_id is null;
  return new;
end;
$$;
drop trigger if exists weekly_attach_comments on public.weekly_checkins;
create trigger weekly_attach_comments after insert on public.weekly_checkins
  for each row execute function public.weekly_attach_comments();

drop policy if exists comments_read on public.checkin_comments;
drop policy if exists comments_insert on public.checkin_comments;
create policy comments_read on public.checkin_comments for select to authenticated
  using (public.can_read_checkin(athlete_id));
create policy comments_insert on public.checkin_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and (
      (kind in ('comment', 'question') and public.is_professional_of(athlete_id, 'checkin'))
      or (kind = 'answer' and athlete_id = auth.uid() and reply_to is not null)
    )
  );

-- Notifiche: atleta e settimana dal commento, non più dal resoconto.
create or replace function public.on_checkin_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text;
begin
  select coalesce(nullif(full_name, ''), 'Qualcuno') into who from profiles where id = new.author_id;
  if new.author_id <> new.athlete_id then
    perform public.notify(new.athlete_id, 'checkin_comment',
      case when new.kind = 'question' then who || ' ti ha fatto una domanda sul check-in' else who || ' ha commentato il tuo check-in' end,
      new.body, '/settimanale?settimana=' || new.week_end);
  else
    for p in select professional_id from care_links
      where athlete_id = new.athlete_id and status = 'active' and 'checkin' = any (modules) loop
      perform public.notify(p.professional_id, 'checkin_comment', who || ' ha risposto sul check-in', new.body,
        '/atleti/' || new.athlete_id || '?sezione=report&settimana=' || new.week_end);
    end loop;
  end if;
  return new;
end;
$$;

-- Il riquadro in chat lo manda solo chi ha scritto il commento, nella chat dell'atleta di quel commento.
create or replace function public.message_checkin_comment_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.checkin_comment_id is not null then
    if new.kind <> 'chat' or not exists (
      select 1 from checkin_comments c
        join care_links l on l.athlete_id = c.athlete_id
      where c.id = new.checkin_comment_id and c.author_id = new.sender_id
        and l.id = new.care_link_id and l.professional_id = new.sender_id
    ) then
      raise exception 'Commento del report non valido.';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.checkin_comment_fill(), public.weekly_attach_comments() from public, anon, authenticated;
