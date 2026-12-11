-- Marchio dello studio con la Æ maiuscola (Nave 10/12): "Vis Æ Vis".
-- Dato dello studio (studios.brand_name), modificabile poi anche dalla console del master.
update public.studios set brand_name = replace(brand_name, 'Vis æ Vis', 'Vis Æ Vis') where brand_name like '%Vis æ Vis%';
update public.studios set name = 'Vis Æ Vis' where name in ('Vis ae Vis', 'Vis æ Vis');
