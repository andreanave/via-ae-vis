-- L'account del master smette di chiamarsi DuxNave e diventa MasterNave (Nave 25/12): è lo stesso account, con lo stesso accesso, i poteri e
-- il registro di prima. Cambia solo il nome mostrato, e solo se è ancora quello vecchio.
update public.profiles set full_name = 'MasterNave' where is_master and full_name = 'DuxNave';
