-- Nave 19/12: «Spalle» divise nei tre capi del deltoide e «Core» solo addominali.
-- Gli esercizi già nel catalogo passano al capo più probabile dal nome (il coach può correggere dal catalogo).
update public.exercises set muscle_group = case
    when lower(name) ~ '(posterior|reverse|rear|face.?pull|aperture inverse|croci inverse|pec.?deck invers|alzate a 90|busto a 90|y.?raise)' then 'Deltoide posteriore'
    when lower(name) ~ '(laterali|lateral|tirate al mento|upright|alzate a y)' then 'Deltoide laterale'
    else 'Deltoide frontale' end
  where muscle_group = 'Deltoidi';

update public.exercises set muscle_group = 'Addominali' where muscle_group = 'Core';
