-- Collaudo dell'IA dei pasti (Nave 13/12, dopo aver messo i segreti Cloudflare): accesa solo per gli account
-- di prova @test.it di Nave. Gli altri atleti restano senza riga in ai_access, quindi spenta.
-- Il segreto AI_MEAL_ENABLED resta l'interruttore generale della edge function.
update public.ai_config set enabled = true, updated_at = now() where id;
insert into public.ai_access (athlete_id, meal_text, meal_photo, enabled_by)
select u.id, true, true, null from auth.users u
join public.profiles p on p.id = u.id
where u.email in ('nave@test.it', 'vals@test.it', 'pino@test.it')
on conflict (athlete_id) do update set meal_text = true, meal_photo = true, updated_at = now();
