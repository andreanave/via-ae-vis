-- Logo e icona di Vis Æ Vis erano ancora serviti dal vecchio indirizzo su GitHub Pages, che si spegne quando la repository
-- diventa privata. Gli stessi file sono già su visaevis.navelab.it: cambia solo l'indirizzo, l'immagine è identica.
update public.studios set
  logo_light_url = replace(logo_light_url, 'https://andreanave.github.io/via-ae-vis/', 'https://visaevis.navelab.it/'),
  logo_dark_url = replace(logo_dark_url, 'https://andreanave.github.io/via-ae-vis/', 'https://visaevis.navelab.it/'),
  icon_url = replace(icon_url, 'https://andreanave.github.io/via-ae-vis/', 'https://visaevis.navelab.it/')
where concat(logo_light_url, logo_dark_url, icon_url) like '%https://andreanave.github.io/via-ae-vis/%';
