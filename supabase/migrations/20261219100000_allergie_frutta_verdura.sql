-- Nave 19/12: tra le allergie anche frutta fresca e verdura fresca (oltre ai 14 allergeni del Reg. UE 1169/2011).
alter table public.athlete_diet_notes drop constraint if exists athlete_diet_notes_allergens_check;
alter table public.athlete_diet_notes add constraint athlete_diet_notes_allergens_check
  check (allergens <@ array['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta_a_guscio',
    'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi', 'frutta_fresca', 'verdura_fresca']::text[]);
