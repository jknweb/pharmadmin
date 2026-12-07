-- Test d'isolation multi-tenant et des permissions (RLS).
-- Crée deux pharmacies et plusieurs comptes, tente des accès croisés, puis annule
-- toutes les écritures en levant une exception finale qui contient le rapport.
-- Résultat attendu : "RAPPORT RLS" avec failed = 0.

do $test$
declare
  u_a_owner uuid := gen_random_uuid();
  u_a_cashier uuid := gen_random_uuid();
  u_b_owner uuid := gen_random_uuid();
  u_outsider uuid := gen_random_uuid();
  u_admin uuid := gen_random_uuid();
  ph_a uuid;
  ph_b uuid;
  br_a uuid;
  br_b uuid;
  prod_a uuid;
  prod_b uuid;
  r_owner uuid;
  r_cashier uuid;
  plan_id uuid;
  n bigint;
  ok boolean;
  results jsonb := '[]'::jsonb;
  failed int := 0;
  passed int := 0;
begin
  -- Préparation (rôle postgres, RLS contournée)
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         'rls-test-' || u || '@example.test', '{}'::jsonb, now(), now()
  from unnest(array[u_a_owner, u_a_cashier, u_b_owner, u_outsider, u_admin]) as u;
  insert into public.platform_admins (user_id) values (u_admin);

  select id into r_owner from public.roles where pharmacy_id is null and code = 'owner';
  select id into r_cashier from public.roles where pharmacy_id is null and code = 'cashier';
  select id into plan_id from public.subscription_plans where code = 'essentiel';

  insert into public.pharmacies (name, slug) values ('Pharmacie A Test', 'rls-test-a-' || substr(md5(random()::text), 1, 6)) returning id into ph_a;
  insert into public.pharmacies (name, slug) values ('Pharmacie B Test', 'rls-test-b-' || substr(md5(random()::text), 1, 6)) returning id into ph_b;
  insert into public.branches (pharmacy_id, name, code, is_main) values (ph_a, 'Siège A', 'A1', true) returning id into br_a;
  insert into public.branches (pharmacy_id, name, code, is_main) values (ph_b, 'Siège B', 'B1', true) returning id into br_b;
  insert into public.subscriptions (pharmacy_id, plan_id, status, trial_ends_at) values
    (ph_a, plan_id, 'trialing', now() + interval '14 days'),
    (ph_b, plan_id, 'trialing', now() + interval '14 days');
  insert into public.memberships (pharmacy_id, user_id, role_id) values
    (ph_a, u_a_owner, r_owner), (ph_a, u_a_cashier, r_cashier), (ph_b, u_b_owner, r_owner);
  insert into public.products (pharmacy_id, name, sale_price) values (ph_a, 'Paracétamol A', 1.5) returning id into prod_a;
  insert into public.products (pharmacy_id, name, sale_price) values (ph_b, 'Amoxicilline B', 3) returning id into prod_b;
  insert into public.product_costs (product_id, pharmacy_id, purchase_price) values (prod_a, ph_a, 0.8), (prod_b, ph_b, 1.9);
  insert into public.product_batches (pharmacy_id, branch_id, product_id, batch_number, expires_on, quantity_received, quantity_remaining, unit_cost)
    values (ph_a, br_a, prod_a, 'LOT-A1', current_date + 200, 100, 100, 0.8);

  ------------------------------------------------------------------
  -- Propriétaire A
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_a_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.products;
  ok := n = 1; results := results || jsonb_build_object('test', 'A voit uniquement ses produits', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.products where id = prod_b;
  ok := n = 0; results := results || jsonb_build_object('test', 'A ne lit pas un produit de B par son id', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.pharmacies;
  ok := n = 1; results := results || jsonb_build_object('test', 'A ne voit que sa pharmacie', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.product_costs;
  ok := n = 1; results := results || jsonb_build_object('test', 'A voit uniquement ses coûts', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.products (pharmacy_id, name) values (ph_b, 'Intrusion');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'A ne crée pas de produit chez B (pharmacy_id forgé)', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.products set name = 'Piraté' where id = prod_b;
  get diagnostics n = row_count;
  ok := n = 0; results := results || jsonb_build_object('test', 'A ne modifie pas un produit de B', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    update public.products set pharmacy_id = ph_b where id = prod_a;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'A ne déplace pas un produit vers B', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    delete from public.products where id = prod_a;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Suppression de produit interdite (archivage seulement)', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.stock_movements (pharmacy_id, branch_id, product_id, batch_id, movement_type, quantity, balance_after)
    select ph_a, br_a, prod_a, id, 'adjustment', 50, 150 from public.product_batches limit 1;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Écriture directe des mouvements de stock interdite', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    update public.product_batches set quantity_remaining = 9999;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Modification directe des quantités de lot interdite', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.memberships (pharmacy_id, user_id, role_id) values (ph_b, u_a_owner, r_owner);
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'A ne s''ajoute pas comme membre de B', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.products (pharmacy_id, name, sale_price) values (ph_a, 'Ibuprofène A', 2);
    ok := true;
  exception when others then ok := false;
  end;
  results := results || jsonb_build_object('test', 'A crée un produit dans sa pharmacie', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';

  ------------------------------------------------------------------
  -- Caissier A
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_a_cashier, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.products where pharmacy_id = ph_a;
  ok := n >= 1; results := results || jsonb_build_object('test', 'Caissier voit les produits', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.product_costs;
  ok := n = 0; results := results || jsonb_build_object('test', 'Caissier ne voit pas les prix d''achat', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.product_batches;
  ok := n = 0; results := results || jsonb_build_object('test', 'Caissier ne voit pas les coûts des lots', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.products (pharmacy_id, name) values (ph_a, 'Par caissier');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Caissier ne crée pas de produit', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.subscriptions;
  ok := n = 0; results := results || jsonb_build_object('test', 'Caissier ne voit pas l''abonnement', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';

  ------------------------------------------------------------------
  -- Utilisateur sans pharmacie
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_outsider, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select (select count(*) from public.products) + (select count(*) from public.pharmacies)
       + (select count(*) from public.branches) + (select count(*) from public.memberships) into n;
  ok := n = 0; results := results || jsonb_build_object('test', 'Utilisateur extérieur ne voit rien', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';

  ------------------------------------------------------------------
  -- Administrateur central : pas d'accès aux données commerciales
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.pharmacies where id in (ph_a, ph_b);
  ok := n = 2; results := results || jsonb_build_object('test', 'Admin voit la liste des pharmacies', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select (select count(*) from public.products) + (select count(*) from public.product_costs) into n;
  ok := n = 0; results := results || jsonb_build_object('test', 'Admin sans autorisation ne voit pas les produits', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';

  insert into public.support_access_grants (pharmacy_id, admin_user_id, granted_by, reason, expires_at)
  values (ph_a, u_admin, u_a_owner, 'Assistance demandée par le propriétaire', now() + interval '2 hours');

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.products where pharmacy_id = ph_a;
  ok := n >= 1; results := results || jsonb_build_object('test', 'Admin avec autorisation lit A', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.products where pharmacy_id = ph_b;
  ok := n = 0; results := results || jsonb_build_object('test', 'Autorisation sur A n''ouvre pas B', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    insert into public.products (pharmacy_id, name) values (ph_a, 'Par admin');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Assistance en lecture seule', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';

  ------------------------------------------------------------------
  -- Abonnement expiré et pharmacie suspendue : écriture bloquée
  ------------------------------------------------------------------
  update public.subscriptions set trial_ends_at = now() - interval '10 days' where pharmacy_id = ph_a;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.products (pharmacy_id, name) values (ph_a, 'Après expiration');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Essai expiré : écriture bloquée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  select count(*) into n from public.products where pharmacy_id = ph_a;
  ok := n >= 1; results := results || jsonb_build_object('test', 'Essai expiré : lecture conservée', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  update public.subscriptions set trial_ends_at = now() + interval '10 days' where pharmacy_id = ph_a;
  update public.pharmacies set status = 'suspended' where id = ph_a;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.products (pharmacy_id, name) values (ph_a, 'Pendant suspension');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Pharmacie suspendue : écriture bloquée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  ------------------------------------------------------------------
  -- Visiteur anonyme
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into n from public.subscription_plans;
  ok := n >= 1; results := results || jsonb_build_object('test', 'Anonyme voit les formules', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  begin
    select count(*) into n from public.pharmacies;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Anonyme ne lit pas les pharmacies', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception 'RAPPORT RLS %', jsonb_build_object('passed', passed, 'failed', failed, 'details', results)::text;
end;
$test$;
