-- Catalogo alimentare: le voci Ciqual doppie di una voce CREA vengono accorpate alla voce CREA.
-- Generato da scripts/catalog_dedup.py (criteri nel file). La voce CREA resta la principale;
-- il nome Ciqual diventa un sinonimo e le versioni Ciqual restano consultabili.
-- Coppie: 90.

create temporary table doppioni (ciqual text, crea text);
insert into doppioni values
  ('20009', '005150'),  -- Carota, cruda -> Carote, crude
  ('20016', '005160'),  -- Cavolfiore, crudo -> Cavolfiore, crudo
  ('20034', '005300'),  -- Cipolla, cruda -> Cipolle, crude
  ('20039', '005650'),  -- Porro, crudo -> Porri, crudi
  ('20052', '005120'),  -- Carciofo, crudo -> Carciofi, crudi
  ('20053', '005500'),  -- Melanzana, cruda -> Melanzane, crude
  ('20054', '005140'),  -- Cardo, crudo -> Cardi, crudi
  ('20055', '005690'),  -- Sedano rapa, crudo -> Sedano rapa, crudo
  ('20059', '005700'),  -- Spinaci, crudi -> Spinaci, crudi
  ('20069', '005210'),  -- Cavolo verza, crudo -> Cavolo verza, cruda
  ('20085', '005640'),  -- Peperone verde, crudo -> Peperoni, verdi, crudi
  ('20087', '005630'),  -- Peperone rosso, crudo -> Peperoni, rossi, crudi
  ('20168', '005620'),  -- Peperone giallo, crudo -> Peperoni, gialli, crudi
  ('20003', '005065'),  -- Barbabietola rossa, cotta -> Barbabietole rosse, cotte, bollite
  ('20015', '005215'),  -- Cavolo verza, cotto -> Cavolo verza, cotto, bollito
  ('20017', '005165'),  -- Cavolfiore, bollito -> Cavolfiore, cotto, bollito
  ('20035', '005305'),  -- Cipolla, cotta -> Cipolle, cotte, bollite
  ('20066', '000070'),  -- Mais dolce, in scatola, sgocciolato -> Mais, dolce, in scatola, sgocciolato
  ('20071', '004325'),  -- Fagiolini, surgelati, cotti -> Fagiolini, surgelati, cotti, bolliti
  ('20241', '005195'),  -- Cardo, cotto -> Cardi, cotti, bolliti
  ('20311', '005215'),  -- Cavolo verza, bollito -> Cavolo verza, cotto, bollito
  ('20327', '005655'),  -- Porro, bollito -> Porri, cotti, bolliti
  ('20336', '005705'),  -- Spinaci, bolliti -> Spinaci, cotti, bolliti
  ('4007', '006585'),  -- Patate novelle, bollite -> Patate novelle, cotte, bollite
  ('4023', '006580'),  -- Patate novelle, crude -> Patate novelle, crude
  ('20359', '004500'),  -- Lenticchie, secche (media) -> Lenticchie, secche
  ('20516', '004000'),  -- Ceci, secchi -> Ceci, secchi
  ('20518', '004410'),  -- Fave, secche -> Fave, secche
  ('13011', '007630'),  -- Datteri secchi, denocciolati -> Datteri, secchi
  ('13013', '007070'),  -- Fichi secchi -> Fichi, secchi
  ('15005', '008570'),  -- Noci, gherigli, secche -> Noci, secche
  ('15020', '008525'),  -- Castagne, bollite -> Castagne, bollite
  ('15026', '008580'),  -- Noci pecan, senza sale aggiunto -> Noci pecan
  ('9322', '000095'),  -- Orzo perlato, bollito, senza sale -> Orzo perlato, cotto, bollito
  ('9341', '000097'),  -- Quinoa, bollita, senza sale -> Quinoa, cotta, bollita
  ('9615', '000076'),  -- Polenta, cotta, senza sale -> Polenta, cotta
  ('9811', '000805'),  -- Pasta di semola, cotta, senza sale -> Pasta di semola, cotta, bollita
  ('9822', '000871'),  -- Pasta secca all'uovo, cotta, senza sale -> Pasta all'uovo, secca, cotta, bollita
  ('9119', '000130'),  -- Riso basmati, crudo -> Riso Basmati, crudo
  ('9340', '000096'),  -- Quinoa, cruda -> Quinoa, cruda
  ('26264', '006590'),  -- Gnocchi di patate, crudi -> Gnocchi di patate, crudi
  ('4090', '504100'),  -- Fecola di patate -> Fecola di patate
  ('9510', '000300'),  -- Amido di mais -> Mais, amido
  ('9520', '000270'),  -- Farina di riso -> Farina di riso
  ('9545', '000260'),  -- Farina di mais -> Farina di mais
  ('9550', '000210'),  -- Farina d'orzo -> Farina d'orzo
  ('9570', '504010'),  -- Farina di castagne -> Farina di castagne
  ('40057', '115269'),  -- Cuore di tacchino, cotto -> Cuore di tacchino, cotto
  ('40118', '115389'),  -- Fegato di tacchino, cotto -> Fegato di tacchino, cotto
  ('6522', '101520'),  -- Vitello, filetto, crudo -> Vitello, filetto, crudo
  ('36017', '106500'),  -- Pollo, petto senza pelle, crudo -> Pollo, petto, crudo
  ('36305', '106800'),  -- Tacchino, coscia con pelle, cruda -> Tacchino, coscio, con pelle, crudo
  ('36401', '108510'),  -- Fagiano, carne, cruda -> Fagiano, crudo
  ('36403', '108510'),  -- Fagiano, carne con pelle, cruda -> Fagiano, crudo
  ('21800', '104300'),  -- Capretto, carne, cruda -> Capretto, crudo
  ('36100', '108530'),  -- Quaglia, carne con pelle, cruda -> Quaglia, crudo
  ('36501', '106150'),  -- Oca, carne con pelle, cruda -> Oca, crudo
  ('36702', '106050'),  -- Faraona, petto, crudo -> Faraona, petto, senza pelle, crudo
  ('36703', '106020'),  -- Faraona, coscia, cruda -> Faraona, coscio, con pelle, crudo
  ('19023', '135810'),  -- Latte intero UHT -> Latte di vacca, UHT, intero
  ('19024', '135010'),  -- Latte intero pastorizzato -> Latte di vacca, pastorizzato, intero
  ('19041', '135820'),  -- Latte parzialmente scremato UHT -> Latte di vacca, UHT, parzialmente scremato
  ('19042', '135020'),  -- Latte parzialmente scremato pastorizzato -> Latte di vacca, pastorizzato, parzialmente scremato
  ('19051', '135030'),  -- Latte scremato pastorizzato -> Latte di vacca, pastorizzato, scremato
  ('19021', '135610'),  -- Latte intero in polvere -> Latte di vacca, in polvere, intero
  ('19044', '135620'),  -- Latte parzialmente scremato in polvere -> Latte di vacca, in polvere, parzialmente scremato
  ('19054', '135630'),  -- Latte scremato in polvere -> Latte di vacca, in polvere, scremato
  ('12001', '160870'),  -- Camembert -> Camembert
  ('12020', '160410'),  -- Brie -> Brie
  ('12524', '162400'),  -- Gorgonzola -> Gorgonzola
  ('12121', '162020'),  -- Fontina -> Fontina
  ('12122', '166050'),  -- Pecorino -> Pecorino
  ('12123', '162410'),  -- Grana Padano -> Grana Padano, DOP
  ('12716', '166100'),  -- Provolone -> Provolone
  ('12726', '160880'),  -- Cheddar -> Cheddar
  ('12729', '161600'),  -- Edam -> Edam
  ('19591', '164810'),  -- Mozzarella di bufala -> Mozzarella di bufala
  ('31008', '210010'),  -- Miele -> Miele
  ('17040', '009610'),  -- Olio di arachidi -> Olio di arachide
  ('17110', '009640'),  -- Olio di germe di grano -> Olio di germe di grano
  ('17130', '009630'),  -- Olio di colza -> Olio di colza
  ('17190', '009660'),  -- Olio di mais -> Olio di mais
  ('17350', '009710'),  -- Olio di vinaccioli -> Olio di vinacciolo
  ('17400', '009690'),  -- Olio di sesamo -> Olio di sesamo
  ('17420', '009700'),  -- Olio di soia -> Olio di soia
  ('17440', '009650'),  -- Olio di girasole -> Olio di girasole
  ('11014', '006840'),  -- Prezzemolo, fresco -> Prezzemolo, fresco
  ('11027', '006810'),  -- Menta, fresca -> Menta, fresca
  ('11033', '006800'),  -- Basilico, fresco -> Basilico, fresco
  ('11068', '006850');  -- Rosmarino, fresco -> Rosmarino, fresco

update public.foods d set merged_into = t.id
from doppioni p join public.foods t on t.source = 'crea' and t.source_ref = p.crea
where d.source = 'ciqual' and d.source_ref = p.ciqual and d.merged_into is null;

update public.foods t set aliases = array(select distinct x from unnest(t.aliases || acc.names) x)
from (select d.merged_into id, array_agg(d.name) names from public.foods d
      join doppioni p on d.source = 'ciqual' and d.source_ref = p.ciqual group by d.merged_into) acc
where t.id = acc.id;

drop table doppioni;

