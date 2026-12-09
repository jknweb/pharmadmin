-- PharmaGest : codes d'erreur métier dédiés
-- P0002 à P0004 sont réservés par PostgreSQL (P0004 = assertion, non interceptable).
--   PH001 : abonnement expiré ou pharmacie suspendue
--   PH002 : stock insuffisant
--   PH003 : caisse non ouverte

do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc ~ 'errcode = ''P000[234]'''
  loop
    v_def := pg_get_functiondef(f.oid);
    v_def := replace(v_def, 'errcode = ''P0002''', 'errcode = ''PH001''');
    v_def := replace(v_def, 'errcode = ''P0003''', 'errcode = ''PH002''');
    v_def := replace(v_def, 'errcode = ''P0004''', 'errcode = ''PH003''');
    execute v_def;
  end loop;
end;
$$;
