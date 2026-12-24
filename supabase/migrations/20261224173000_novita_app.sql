-- Novità dell'app (Nave 24/12): quali aggiornamenti ha già visto ogni persona, su qualunque dispositivo.
-- Una riga in app_guides con guide = 'novita'; in progress i nomi dei file di src/novita/ già visti.
alter table public.app_guides drop constraint if exists app_guides_guide_check;
alter table public.app_guides add constraint app_guides_guide_check check (guide in ('benvenuto', 'notifiche', 'studio', 'novita'));
alter table public.app_guides drop constraint if exists app_guides_progress_check;
alter table public.app_guides add constraint app_guides_progress_check
  check (cardinality(progress) <= case when guide = 'novita' then 300 else 20 end);
