-- Spunta «Fatto» dei pasti togliibile (Nave 20/12): un pasto dato per fatto dall'orario si può segnare
-- «non ancora fatto» e poi rispuntare a mano. Serve uno stato in più nel diario: 'open'.
alter table public.meal_logs drop constraint if exists meal_logs_status_check;
alter table public.meal_logs add constraint meal_logs_status_check check (status in ('done', 'skipped', 'open'));
