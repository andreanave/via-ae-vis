-- Catalogo alimentare, seconda pulizia dei doppioni Ciqual/CREA (Nave 10/12: "prova a rimuovere le cose duplicate,
-- ma su questi elementi ci lavoreremo meglio più avanti"). Coppie scelte a mano tra quelle proposte da un confronto
-- più largo di scripts/catalog_dedup.py: stesso alimento e stesso stato, cambia solo il modo di scriverlo
-- ("Riso integrale, crudo" e "Riso, integrale"). Restano separate varietà diverse (fagiolini a corallo, patate con
-- buccia, olio extravergine). Stesso effetto della prima pulizia: la voce CREA resta, quella Ciqual diventa un sinonimo.
-- Coppie: 26.

create temporary table doppioni (ciqual text, crea text);
insert into doppioni values
  ('20014', '005190'),  -- Cavolo rosso, crudo -> Cavolo cappuccio, rosso, crudo
  ('20137', '006680'),  -- Pomodori pelati, in scatola, con il succo -> Pomodori, pelati in scatola
  ('28480', '105210'),  -- Maiale, noce di lombo, cruda -> Maiale, lombo, crudo
  ('36304', '106850'),  -- Tacchino, fesa a fette, cruda -> Tacchino, fesa, crudo
  ('20023', '005680'),  -- Sedano, coste, crudo -> Sedano, crudo
  ('20057', '005110'),  -- Broccolo, crudo -> Broccolo a testa, crudo
  ('20160', '006030'),  -- Porcini, crudi -> Funghi porcini, crudi
  ('4008', '006500'),  -- Patate, pelate, crude -> Patate, crude
  ('15202', '009010'),  -- Burro di arachidi -> Burro d'arachidi
  ('9102', '000110'),  -- Riso integrale, crudo -> Riso, integrale
  ('9321', '000090'),  -- Orzo perlato, crudo -> Orzo perlato
  ('9810', '000800'),  -- Pasta di semola, cruda -> Pasta di semola
  ('40115', '115380'),  -- Fegato di tacchino, crudo -> Fegato di tacchino
  ('19250', '131010'),  -- Latte di pecora intero -> Latte di pecora
  ('17030', '009670'),  -- Olio di mandorle -> Olio di mandorle dolci
  ('11015', '006820'),  -- Pepe nero macinato -> Pepe nero
  ('9871', '000855'),  -- Pasta integrale, cotta, senza sale -> Pasta di semola, integrale, cotta, bollita
  ('36308', '106856'),  -- Tacchino, fesa a fette, al forno -> Tacchino, fesa, cotta, al forno
  ('20058', '005170'),  -- Cavolini di Bruxelles, crudi -> Cavoli di Bruxelles, crudi
  ('12114', '162420'),  -- Groviera (Gruyère) -> Groviera
  ('9870', '000850'),  -- Pasta integrale, cruda -> Pasta di semola, integrale
  ('20020', '005730'),  -- Zucchina, polpa e buccia, cruda -> Zucchine, crude
  ('15006', '007520'),  -- Cocco, polpa fresca -> Cocco, fresco
  ('9101', '000120'),  -- Riso bianco parboiled, crudo -> Riso, parboiled
  ('20351', '005105'),  -- Broccoli, cotti (media) -> Broccolo a testa, cotto, bollito
  ('13715', '007020');  -- Albicocche sciroppate, in scatola, con lo sciroppo -> Albicocche, sciroppate

update public.foods d set merged_into = t.id
from doppioni p join public.foods t on t.source = 'crea' and t.source_ref = p.crea and t.merged_into is null
where d.source = 'ciqual' and d.source_ref = p.ciqual and d.merged_into is null;

update public.foods t set aliases = array(select distinct x from unnest(t.aliases || acc.names) x)
from (select d.merged_into id, array_agg(d.name) names from public.foods d
      join doppioni p on d.source = 'ciqual' and d.source_ref = p.ciqual group by d.merged_into) acc
where t.id = acc.id;

drop table doppioni;


-- Due voci Ciqual con lo stesso identico nome: la seconda si accorpa alla prima.
update public.foods d set merged_into = t.id
from (values ('20540', '20513'), ('6103', '6001')) p(dup, main)
join public.foods t on t.source = 'ciqual' and t.source_ref = p.main and t.merged_into is null
where d.source = 'ciqual' and d.source_ref = p.dup and d.merged_into is null;
