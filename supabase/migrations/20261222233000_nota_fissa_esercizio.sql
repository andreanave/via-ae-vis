-- Nota fissa sull'esercizio (Nave 22/12): le note scritte in seduta si rivedono solo nei due allenamenti dopo;
-- quella che l'atleta tiene «fissa» sta qui, accanto alle regolazioni del macchinario, con le stesse regole di accesso.
alter table public.machine_settings
  add column pinned_note text not null default '' check (length(pinned_note) <= 1000);
