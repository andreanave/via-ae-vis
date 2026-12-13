-- Preferenze del coach (Nave 13/12): che cosa mostrare sotto l'atleta e nel report, valide su ogni dispositivo.
-- Esempi: età di dieta e scheda accese o spente, cambi di piano sui grafici, settimane dello storico report,
-- voci dell'anteprima del report. Le modifica solo la persona stessa, come il resto del proprio profilo.
alter table public.profiles add column if not exists coach_prefs jsonb not null default '{}'::jsonb
  check (jsonb_typeof(coach_prefs) = 'object' and pg_column_size(coach_prefs) <= 8192);
grant update (coach_prefs) on public.profiles to authenticated;
