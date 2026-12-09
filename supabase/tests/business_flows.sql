-- Test d'intégration des flux métier : inscription, invitations, stock FEFO, caisse, ventes,
-- idempotence, remises, annulation, retour, transfert, inventaire, rapports et isolation.
-- Toutes les écritures sont annulées par l'exception finale qui contient le rapport.
-- Résultat attendu : "RAPPORT METIER" avec failed = 0.

do $test$
declare
  u_owner uuid := gen_random_uuid();
  u_cashier uuid := gen_random_uuid();
  u_other uuid := gen_random_uuid();
  e_cashier text := 'caisse-' || substr(md5(random()::text), 1, 8) || '@example.test';
  v_slug text;
  v_other_slug text;
  ph uuid;
  ph_other uuid;
  br uuid;
  br2 uuid;
  reg uuid;
  reg_cashier uuid;
  prod uuid;
  unit_box uuid;
  m_cash_usd uuid;
  m_mpesa uuid;
  b1 uuid;
  b2 uuid;
  b_expired uuid;
  sess uuid;
  sess_cashier uuid;
  token text;
  req uuid := gen_random_uuid();
  res jsonb;
  res2 jsonb;
  sale1 uuid;
  sale2 uuid;
  item2 uuid;
  tr uuid;
  inv uuid;
  inv_item record;
  n bigint;
  q integer;
  amt numeric;
  st text;
  ok boolean;
  results jsonb := '[]'::jsonb;
  failed int := 0;
  passed int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values
    (u_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-' || u_owner || '@example.test', now(), '{"full_name":"Test Propriétaire"}', now(), now()),
    (u_cashier, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e_cashier, now(), '{"full_name":"Test Caissier"}', now(), now()),
    (u_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other-' || u_other || '@example.test', now(), '{}', now(), now());

  ------------------------------------------------------------------
  -- Inscription et configuration par le propriétaire
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  v_slug := public.create_pharmacy_workspace('Pharmacie Flux Test', 'flux-' || substr(md5(random()::text), 1, 8), '+243800000000', 'Kinshasa');
  select id into ph from public.pharmacies where slug = v_slug;
  select id into br from public.branches where pharmacy_id = ph and is_main;
  select id into reg from public.cash_registers where branch_id = br;
  select id into m_cash_usd from public.payment_methods where pharmacy_id = ph and code = 'cash_usd';
  select id into m_mpesa from public.payment_methods where pharmacy_id = ph and code = 'mpesa';
  ok := ph is not null and br is not null and reg is not null and m_cash_usd is not null;
  results := results || jsonb_build_object('test', 'Création de l''espace (succursale, caisse, paiements)', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  res := public.get_workspace(v_slug);
  ok := (res -> 'role' ->> 'code') = 'owner' and (res ->> 'writable')::boolean and (res -> 'subscription' ->> 'status') = 'trialing';
  results := results || jsonb_build_object('test', 'Contexte de l''espace : propriétaire, essai, écriture', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.products (pharmacy_id, name, sale_price, min_stock, base_unit)
    values (ph, 'Paracétamol 500 mg', 2, 10, 'comprimé') returning id into prod;
  insert into public.product_units (pharmacy_id, product_id, name, factor) values (ph, prod, 'Boîte de 10', 10) returning id into unit_box;
  perform public.set_exchange_rate(ph, 'CDF', 2800);

  b1 := public.stock_receive(ph, br, prod, 'l-court', current_date + 30, 5, 1, null, null, 'Stock initial');
  b2 := public.stock_receive(ph, br, prod, 'L-LONG', current_date + 200, 50, 1.2, null, null, 'Stock initial');
  select batch_number into st from public.product_batches where id = b1;
  ok := st = 'L-COURT';
  results := results || jsonb_build_object('test', 'Numéro de lot normalisé en majuscules', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.stock_receive(ph, br, prod, 'L-PERIME', current_date - 1, 5, 1);
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Entrée d''un lot périmé refusée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  insert into public.product_batches (pharmacy_id, branch_id, product_id, batch_number, expires_on, quantity_received, quantity_remaining, unit_cost)
    values (ph, br, prod, 'L-EXPIRE', current_date - 2, 20, 20, 0.5) returning id into b_expired;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  ------------------------------------------------------------------
  -- Caisse et vente FEFO
  ------------------------------------------------------------------
  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 1)),
                               jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 2)));
    ok := false; st := null;
  exception when others then ok := sqlstate = 'PH003'; st := sqlstate;
  end;
  results := results || jsonb_build_object('test', 'Vente refusée sans caisse ouverte', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  sess := public.open_cash_session(reg, '{"USD": 10}'::jsonb);

  res := public.create_sale(ph, br, req, jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 8)),
                            jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 20)));
  sale1 := (res ->> 'sale_id')::uuid;
  ok := (res ->> 'total')::numeric = 16 and (res ->> 'change')::numeric = 4;
  results := results || jsonb_build_object('test', 'Total et monnaie calculés par le serveur', 'ok', ok, 'valeur', res - 'lines');
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select quantity_remaining into q from public.product_batches where id = b1;
  ok := q = 0;
  select quantity_remaining into q from public.product_batches where id = b2;
  ok := ok and q = 47;
  select quantity_remaining into q from public.product_batches where id = b_expired;
  ok := ok and q = 20;
  results := results || jsonb_build_object('test', 'FEFO : lot court vidé, lot long entamé, lot périmé intact', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  res2 := public.create_sale(ph, br, req, jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 8)),
                             jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 20)));
  select count(*) into n from public.sales where pharmacy_id = ph;
  ok := (res2 ->> 'duplicate')::boolean and (res2 ->> 'sale_id')::uuid = sale1 and n = 1;
  results := results || jsonb_build_object('test', 'Idempotence : requête rejouée sans double vente', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 1000)),
                               jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 5000)));
    ok := false; st := null;
  exception when others then ok := sqlstate = 'PH002'; st := sqlstate;
  end;
  select count(*) into n from public.sales where pharmacy_id = ph;
  ok := ok and n = 1;
  results := results || jsonb_build_object('test', 'Stock insuffisant : vente refusée et rien enregistré', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 2)),
                               jsonb_build_array(jsonb_build_object('method_id', m_mpesa, 'amount', 1)));
    ok := false;
  exception when others then ok := sqlerrm like 'Paiement insuffisant%';
  end;
  results := results || jsonb_build_object('test', 'Paiement insuffisant refusé', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 10, 'discount', 5)),
                               jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 20)));
    ok := false;
  exception when others then ok := sqlerrm like 'Remise supérieure%';
  end;
  results := results || jsonb_build_object('test', 'Remise au-delà du maximum (10 %) refusée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Vente d'une boîte (10 comprimés) payée en CDF par M-Pesa
  res := public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 1, 'unit_id', unit_box)),
                            jsonb_build_array(jsonb_build_object('method_id', m_mpesa, 'amount', 56000, 'currency', 'CDF')));
  sale2 := (res ->> 'sale_id')::uuid;
  select quantity_remaining into q from public.product_batches where id = b2;
  ok := (res ->> 'total')::numeric = 20 and (res ->> 'change')::numeric = 0 and q = 37;
  results := results || jsonb_build_object('test', 'Vente par boîte en CDF convertie au taux du jour', 'ok', ok, 'valeur', q);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ------------------------------------------------------------------
  -- Annulation et retour
  ------------------------------------------------------------------
  perform public.void_sale(sale1, 'Erreur de saisie');
  select quantity_remaining into q from public.product_batches where id = b1;
  ok := q = 5;
  select quantity_remaining into q from public.product_batches where id = b2;
  ok := ok and q = 40;
  select status into st from public.sales where id = sale1;
  ok := ok and st = 'voided';
  results := results || jsonb_build_object('test', 'Annulation : stock rétabli sur les lots d''origine', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.void_sale(sale1, 'Deuxième fois');
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Double annulation refusée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into item2 from public.sale_items where sale_id = sale2;
  res := public.return_sale(sale2, gen_random_uuid(), jsonb_build_array(jsonb_build_object('sale_item_id', item2, 'quantity', 1)),
                            'Client mécontent', m_cash_usd, true);
  select status into st from public.sales where id = sale2;
  select quantity_remaining into q from public.product_batches where id = b2;
  ok := (res ->> 'total')::numeric = 20 and st = 'refunded' and q = 50;
  results := results || jsonb_build_object('test', 'Retour total : remboursement et remise en stock', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Espèces attendues : 10 + 20 - 4 (monnaie) - 20 + 4 (annulation) - 20 (retour) = -10 ; seul l'USD bouge
  select expected into amt from public.cash_session_summary(sess) where currency = 'USD';
  ok := amt = -10;
  results := results || jsonb_build_object('test', 'Caisse : espèces attendues exactes', 'ok', ok, 'valeur', amt);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  res := public.close_cash_session(sess, '{"USD": 0}'::jsonb, 'Clôture test');
  ok := (res -> 0 ->> 'difference')::numeric = 10;
  results := results || jsonb_build_object('test', 'Clôture : écart calculé', 'ok', ok, 'valeur', res);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ------------------------------------------------------------------
  -- Personnel : invitation d'un caissier
  ------------------------------------------------------------------
  token := public.invite_member(ph, e_cashier, 'cashier');
  perform set_config('request.jwt.claims', json_build_object('sub', u_cashier, 'role', 'authenticated')::text, true);
  ok := public.accept_invitation(token) = v_slug;
  results := results || jsonb_build_object('test', 'Invitation acceptée par le caissier', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into reg_cashier from public.cash_registers where branch_id = br;
  sess_cashier := public.open_cash_session(reg_cashier, '{}'::jsonb);
  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 2, 'discount', 0.1)),
                               jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 4)));
    ok := false; st := null;
  exception when others then ok := sqlstate = '42501'; st := sqlstate;
  end;
  results := results || jsonb_build_object('test', 'Caissier sans droit de remise refusé', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  res := public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 2)),
                            jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 4)));
  ok := (res ->> 'total')::numeric = 4;
  results := results || jsonb_build_object('test', 'Caissier encaisse une vente simple', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.void_sale((res ->> 'sale_id')::uuid, 'Tentative');
    ok := false; st := null;
  exception when others then ok := sqlstate = '42501'; st := sqlstate;
  end;
  results := results || jsonb_build_object('test', 'Caissier ne peut pas annuler une vente', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.product_costs;
  ok := n = 0;
  results := results || jsonb_build_object('test', 'Caissier ne voit pas les coûts d''achat', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.stock_adjust(b2, -1, 'loss', 'Casse');
    ok := false;
  exception when others then ok := sqlstate = '42501';
  end;
  results := results || jsonb_build_object('test', 'Caissier ne peut pas ajuster le stock', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ------------------------------------------------------------------
  -- Transfert et inventaire (propriétaire)
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  insert into public.branches (pharmacy_id, name, code) values (ph, 'Annexe', 'ANX') returning id into br2;
  tr := public.create_stock_transfer(ph, br, br2, jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 10)));
  perform public.receive_stock_transfer(tr);
  select coalesce(sum(quantity_remaining), 0) into q from public.product_batches where branch_id = br2;
  ok := q = 10;
  select status into st from public.stock_transfers where id = tr;
  ok := ok and st = 'received';
  results := results || jsonb_build_object('test', 'Transfert FEFO envoyé puis reçu', 'ok', ok, 'valeur', q);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  inv := public.start_inventory(ph, br);
  for inv_item in select id, expected_quantity, batch_id from public.inventory_items where session_id = inv loop
    perform public.record_inventory_count(inv_item.id,
      case when inv_item.batch_id = b2 then inv_item.expected_quantity - 1 else inv_item.expected_quantity end,
      case when inv_item.batch_id = b2 then 'Comprimé manquant' end);
  end loop;
  select quantity_remaining into q from public.product_batches where id = b2;
  n := public.close_inventory(inv);
  select quantity_remaining into amt from public.product_batches where id = b2;
  ok := n = 1 and amt = q - 1;
  results := results || jsonb_build_object('test', 'Inventaire : écart justifié appliqué', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.stock_movements where batch_id = b2;
  ok := n >= 6;
  results := results || jsonb_build_object('test', 'Mouvements tracés sur le lot', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    update public.stock_movements set quantity = 0 where batch_id = b2;
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Mouvements de stock non modifiables', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ------------------------------------------------------------------
  -- Rapports et notifications
  ------------------------------------------------------------------
  res := public.dashboard_summary(ph);
  ok := (res -> 'today' ->> 'sales_count')::int = 2 and (res -> 'stock' ->> 'expired')::int = 1;
  results := results || jsonb_build_object('test', 'Tableau de bord cohérent', 'ok', ok, 'valeur', res -> 'today');
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  res := public.report_financial(ph, current_date, current_date);
  ok := (res ->> 'net_revenue')::numeric = 4 and (res ->> 'cogs')::numeric > 0;
  results := results || jsonb_build_object('test', 'Rapport financier (CA net, coût des ventes)', 'ok', ok, 'valeur', res);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.report_sales(ph, current_date - 7, current_date, null, 'user');
  ok := n = 2;
  results := results || jsonb_build_object('test', 'Ventes par vendeur', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.refresh_notifications(ph);
  select count(*) into n from public.notifications where pharmacy_id = ph and type = 'expired';
  ok := n = 1;
  perform public.refresh_notifications(ph);
  select count(*) into n from public.notifications where pharmacy_id = ph and type = 'expired';
  ok := ok and n = 1;
  results := results || jsonb_build_object('test', 'Alerte de lot périmé créée une seule fois', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.expiry_report(ph, null, 90);
  ok := n >= 2;
  results := results || jsonb_build_object('test', 'Rapport de péremption', 'ok', ok, 'valeur', n);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ------------------------------------------------------------------
  -- Isolation entre pharmacies
  ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  v_other_slug := public.create_pharmacy_workspace('Autre Pharmacie', 'autre-' || substr(md5(random()::text), 1, 8));
  select id into ph_other from public.pharmacies where slug = v_other_slug;

  begin
    perform public.create_sale(ph, br, gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', prod, 'quantity', 1)),
                               jsonb_build_array(jsonb_build_object('method_id', m_cash_usd, 'amount', 2)));
    ok := false; st := null;
  exception when others then ok := sqlstate = '42501'; st := sqlstate;
  end;
  results := results || jsonb_build_object('test', 'Vente dans une autre pharmacie refusée', 'ok', ok, 'valeur', st);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := public.get_workspace(v_slug) is null;
  results := results || jsonb_build_object('test', 'Contexte d''une autre pharmacie inaccessible', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.dashboard_summary(ph);
    ok := false;
  exception when others then ok := sqlstate = '42501';
  end;
  results := results || jsonb_build_object('test', 'Tableau de bord d''une autre pharmacie refusé', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.stock_receive(ph_other, br, prod, 'X', current_date + 100, 1, 1);
    ok := false;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('test', 'Entrée de stock avec succursale étrangère refusée', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  begin
    perform public.admin_platform_stats();
    ok := false;
  exception when others then ok := sqlstate = '42501';
  end;
  results := results || jsonb_build_object('test', 'Statistiques plateforme réservées aux admins', 'ok', ok);
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception 'RAPPORT METIER %', jsonb_build_object('passed', passed, 'failed', failed,
    'echecs', (select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(results) r where not (r ->> 'ok')::boolean));
end;
$test$;
