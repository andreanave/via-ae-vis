-- Ordine della rotazione delle sedute (Nave 10/12, scheda di Toty: Push, Pull 1, Push, Pull 2, Lower).
-- Elenco degli id delle sedute nell'ordine in cui si alternano: la stessa seduta può comparire più volte, così una
-- giornata che si ripete resta una seduta sola (si modifica una volta, lo storico è uno). Vuoto = sedute in ordine.
-- Nessuna tabella nuova: valgono le regole RLS di programs.
alter table public.programs add column if not exists rotation uuid[];
comment on column public.programs.rotation is 'Id delle sedute nell''ordine della rotazione; una seduta può ripetersi. Null = ordine delle sedute.';
