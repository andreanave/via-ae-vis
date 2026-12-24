-- Configurazione passo passo di uno studio o di un coach (Nave 23/12): guide = 'studio' in app_guides.
-- progress = passi già rivisti; done_at vuoto finché non è finita. Le impostazioni stanno dove sono sempre state
-- (studios, practice_settings, intake_forms): la guida le mostra e non le azzera mai.
alter table public.app_guides drop constraint if exists app_guides_guide_check;
alter table public.app_guides add constraint app_guides_guide_check check (guide in ('benvenuto', 'notifiche', 'studio'));
alter table public.app_guides alter column done_at drop not null;
alter table public.app_guides add column progress text[] not null default '{}' check (cardinality(progress) <= 20);

create policy app_guides_update on public.app_guides for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant update (progress, done_at) on public.app_guides to authenticated;
-- Il master vede a che punto è la configurazione di ogni professionista (solo quella, non le altre guide).
create policy app_guides_master_read on public.app_guides for select to authenticated
  using (guide = 'studio' and (select public.is_master()));
