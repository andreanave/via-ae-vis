-- Nave 25/12: sì alla lettura con l'IA delle diete scritte a mano o poco chiare, foto e testo senza nome.
-- Accesa per tutti, anche per chi si iscrive da ora: la usa solo chi può importare una dieta (coach e persone autonome).
-- Dalla Gestione › IA si spegne persona per persona. I limiti giornalieri restano quelli delle altre letture.
alter table public.ai_access alter column diet set default true;
update public.ai_access set diet = true, updated_at = now() where not diet;
