-- Le password iniziali degli account di prova stavano, cifrate, nel codice pubblico (tolte il 22/12, ma la cronologia resta).
-- Nave 26/12: chiudere l'accesso a chi ha ancora quella. Il confronto è sull'impronta, quindi chi nel frattempo ne ha
-- scelta un'altra non viene toccato. Si azzera solo la password: account, dieta, scheda e storico restano, e si rientra con
-- il link di attivazione o con una password provvisoria dalla Gestione.
do $$
declare u uuid;
begin
  for u in select id from auth.users where md5(encrypted_password) in (
    'fc41c0a980c7bc39af0ef7a990be3451', '003d387396fb478fffe2595d6965e203', 'b791986061cf5eca59d8778ae9e5f009',
    '6862a6ea3b32e5b0355216004a9c443a', '60296efdc42359ca059b3c38899f5f59', '2067b14b7223c8bf7bb22bddfba03a91',
    'f275e92cc8cb3662940d4755cb072bf8', 'fcff6d936c873b75116623579be846b3', 'b3558e933c9177152f2748e467b562c2') loop
    update auth.users set
      encrypted_password = extensions.crypt(gen_random_uuid()::text || gen_random_uuid()::text, extensions.gen_salt('bf', 10)),
      recovery_token = '',
      updated_at = now()
    where id = u;
    delete from auth.sessions where user_id = u;
  end loop;
end $$;
