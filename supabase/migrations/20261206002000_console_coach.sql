-- Console del coach (6/12).
-- 1) Gruppi muscolari: la lista di Nave (17 voci). I valori vecchi passano alla voce nuova che corrisponde;
--    Cardio e Altro non hanno corrispondenza e restano senza gruppo.
update public.exercises set muscle_group = case muscle_group
    when 'Femorali' then 'Ischiocrurali'
    when 'Adduttori' then 'Adduttori coscia'
    when 'Lombari' then 'Erettori spinali'
    else null end
  where muscle_group is not null and muscle_group not in (
    'Abduttori coscia', 'Addominali', 'Adduttori coscia', 'Avambracci', 'Bicipiti', 'Core', 'Deltoidi',
    'Erettori spinali', 'Glutei', 'Dorsali', 'Ischiocrurali', 'Pettorali', 'Polpacci', 'Quadricipiti',
    'Tibiali', 'Tricipiti', 'Upper-back');

-- 2) Grafici del Report: minimo e massimo degli assi scelti dal coach per quell'atleta,
--    es. {"weight": {"min": 70, "max": 90}}. Sta nella nota privata del coach: stesse regole di accesso
--    (solo il coach che segue l'atleta e il master; l'atleta non la vede).
alter table public.coach_notes
  add column if not exists chart_ranges jsonb not null default '{}'::jsonb
    check (jsonb_typeof(chart_ranges) = 'object');
