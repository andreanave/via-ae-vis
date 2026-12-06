-- "Oggi riposo" e Annulla (revisione ChatGPT del 6/12): ogni riga dello spostamento ricorda la scelta a mano
-- che c'era prima su quel giorno (tipo di giorno, allenamento o riposo), così annullando torna quella
-- e non il giorno standard. Null = prima non c'era nessuna scelta.
alter table public.schedule_overrides add column if not exists prev jsonb;
