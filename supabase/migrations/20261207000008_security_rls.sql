-- PharmaGest : fonctions de sécurité et politiques RLS
--
-- Principe : l'identité vient uniquement du jeton signé (auth.uid()). Les politiques
-- comparent le pharmacy_id de chaque ligne à la liste des pharmacies dont
-- l'utilisateur est membre actif avec la permission requise. Un pharmacy_id envoyé
-- par le navigateur n'est donc jamais cru sur parole.
-- Les fonctions renvoient des ensembles évalués une seule fois par requête
-- (sous-requête non corrélée), ce qui reste rapide avec des milliers de pharmacies.

------------------------------------------------------------------------------
-- Fonctions d'appartenance
------------------------------------------------------------------------------

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())
  );
$$;

-- Pharmacies dont l'utilisateur est membre actif
create or replace function private.member_pharmacy_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.pharmacy_id
  from public.memberships m
  join public.pharmacies ph on ph.id = m.pharmacy_id and ph.status <> 'closed'
  where m.user_id = (select auth.uid()) and m.status = 'active';
$$;

-- Pharmacies où l'utilisateur détient une permission.
-- Un accès d'assistance actif n'ouvre que les permissions de consultation (*.view*).
create or replace function private.pharmacies_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.pharmacy_id
  from public.memberships m
  join public.role_permissions rp on rp.role_id = m.role_id and rp.permission_code = p_permission
  join public.pharmacies ph on ph.id = m.pharmacy_id and ph.status <> 'closed'
  where m.user_id = (select auth.uid()) and m.status = 'active'
  union
  select g.pharmacy_id
  from public.support_access_grants g
  where p_permission like '%.view%'
    and g.admin_user_id = (select auth.uid())
    and g.revoked_at is null
    and g.expires_at > now()
    and exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

-- Pharmacie autorisée à écrire : active, et abonnement ou essai en cours (3 jours de grâce)
create or replace function private.is_pharmacy_writable(p_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pharmacies ph
    join public.subscriptions s on s.pharmacy_id = ph.id
    where ph.id = p_pharmacy_id
      and ph.status = 'active'
      and s.status in ('trialing', 'active', 'past_due')
      and coalesce(s.current_period_end, s.trial_ends_at) > now() - interval '3 days'
  );
$$;

-- Pharmacies où l'utilisateur peut écrire avec cette permission (jamais via l'assistance)
create or replace function private.writable_pharmacies_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.pharmacy_id
  from public.memberships m
  join public.role_permissions rp on rp.role_id = m.role_id and rp.permission_code = p_permission
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and private.is_pharmacy_writable(m.pharmacy_id);
$$;

-- Succursales accessibles (toutes, ou seulement celles attribuées au membre)
create or replace function private.accessible_branch_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.branches b
  join public.memberships m on m.pharmacy_id = b.pharmacy_id
  join public.pharmacies ph on ph.id = b.pharmacy_id and ph.status <> 'closed'
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and (
      m.all_branches
      or exists (
        select 1 from public.membership_branches mb
        where mb.membership_id = m.id and mb.branch_id = b.id
      )
    )
  union
  select b.id
  from public.branches b
  join public.support_access_grants g on g.pharmacy_id = b.pharmacy_id
  where g.admin_user_id = (select auth.uid())
    and g.revoked_at is null
    and g.expires_at > now()
    and exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

-- Utilisateurs qui partagent une pharmacie avec l'utilisateur courant
create or replace function private.colleague_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m2.user_id
  from public.memberships m1
  join public.memberships m2 on m2.pharmacy_id = m1.pharmacy_id
  where m1.user_id = (select auth.uid()) and m1.status = 'active';
$$;

-- Vérification ponctuelle, utilisée par les fonctions métier côté serveur
create or replace function private.has_permission(p_pharmacy_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_pharmacy_id in (select private.pharmacies_with_permission(p_permission));
$$;

create or replace function private.can_write(p_pharmacy_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_pharmacy_id in (select private.writable_pharmacies_with_permission(p_permission));
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

------------------------------------------------------------------------------
-- Droits de base : anon n'a accès à rien sauf la liste publique des formules.
-- authenticated ne garde que la lecture ; l'écriture est ouverte table par table.
------------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

grant select on public.subscription_plans to anon;

-- Activation de RLS partout
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

------------------------------------------------------------------------------
-- Pharmacies, succursales, profils, rôles, membres
------------------------------------------------------------------------------

create policy pharmacies_select on public.pharmacies for select to authenticated
  using (
    id in (select private.member_pharmacy_ids())
    or id in (select private.pharmacies_with_permission('settings.view'))
    or (select private.is_platform_admin())
  );
create policy pharmacies_update on public.pharmacies for update to authenticated
  using (id in (select private.writable_pharmacies_with_permission('settings.manage')))
  with check (id in (select private.writable_pharmacies_with_permission('settings.manage')));
grant update (name, legal_name, tax_id, license_number, phone, email, address, city, timezone)
  on public.pharmacies to authenticated;

create policy branches_select on public.branches for select to authenticated
  using (
    id in (select private.accessible_branch_ids())
    or pharmacy_id in (select private.pharmacies_with_permission('branches.manage'))
  );
create policy branches_insert on public.branches for insert to authenticated
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('branches.manage')));
create policy branches_update on public.branches for update to authenticated
  using (pharmacy_id in (select private.writable_pharmacies_with_permission('branches.manage')))
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('branches.manage')));
grant insert (pharmacy_id, name, code, address, city, phone) on public.branches to authenticated;
grant update (name, code, address, city, phone, status) on public.branches to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select private.colleague_user_ids()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

create policy permissions_select on public.permissions for select to authenticated using (true);

create policy roles_select on public.roles for select to authenticated
  using (pharmacy_id is null or pharmacy_id in (select private.member_pharmacy_ids()));

create policy role_permissions_select on public.role_permissions for select to authenticated
  using (exists (select 1 from public.roles r where r.id = role_id));

create policy memberships_select on public.memberships for select to authenticated
  using (
    user_id = (select auth.uid())
    or pharmacy_id in (select private.pharmacies_with_permission('staff.view'))
  );

create policy membership_branches_select on public.membership_branches for select to authenticated
  using (
    exists (select 1 from public.memberships m where m.id = membership_id and m.user_id = (select auth.uid()))
    or pharmacy_id in (select private.pharmacies_with_permission('staff.view'))
  );

create policy platform_admins_select on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy support_access_grants_select on public.support_access_grants for select to authenticated
  using (
    admin_user_id = (select auth.uid())
    or pharmacy_id in (select private.pharmacies_with_permission('settings.manage'))
  );

-- document_sequences : aucune politique, accès uniquement via fonctions serveur
revoke select on public.document_sequences from authenticated;

------------------------------------------------------------------------------
-- Catalogue
------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'manufacturers', 'products', 'product_units'] loop
    execute format($f$
      create policy %1$I on public.%2$I for select to authenticated
        using (pharmacy_id in (select private.pharmacies_with_permission('products.view')))
    $f$, t || '_select', t);
    execute format($f$
      create policy %1$I on public.%2$I for insert to authenticated
        with check (pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage')))
    $f$, t || '_insert', t);
    execute format($f$
      create policy %1$I on public.%2$I for update to authenticated
        using (pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage')))
        with check (pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage')))
    $f$, t || '_update', t);
  end loop;
end;
$$;
grant insert (pharmacy_id, name, parent_id) on public.categories to authenticated;
grant update (name, parent_id) on public.categories to authenticated;
grant insert (pharmacy_id, name, country) on public.manufacturers to authenticated;
grant update (name, country) on public.manufacturers to authenticated;
grant insert (pharmacy_id, name, generic_name, code, barcode, category_id, manufacturer_id, dosage, dosage_form,
  packaging, base_unit, sale_price, min_stock, requires_prescription, description)
  on public.products to authenticated;
grant update (name, generic_name, code, barcode, category_id, manufacturer_id, dosage, dosage_form,
  packaging, base_unit, sale_price, min_stock, requires_prescription, description, status)
  on public.products to authenticated;
grant insert (pharmacy_id, product_id, name, factor, barcode, sale_price, is_default_sale)
  on public.product_units to authenticated;
grant update (name, barcode, sale_price, is_default_sale) on public.product_units to authenticated;

create policy product_costs_select on public.product_costs for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('products.view_costs')));
create policy product_costs_insert on public.product_costs for insert to authenticated
  with check (
    pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage'))
    and pharmacy_id in (select private.pharmacies_with_permission('products.view_costs'))
  );
create policy product_costs_update on public.product_costs for update to authenticated
  using (
    pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage'))
    and pharmacy_id in (select private.pharmacies_with_permission('products.view_costs'))
  )
  with check (
    pharmacy_id in (select private.writable_pharmacies_with_permission('products.manage'))
    and pharmacy_id in (select private.pharmacies_with_permission('products.view_costs'))
  );
grant insert (product_id, pharmacy_id, purchase_price) on public.product_costs to authenticated;
grant update (purchase_price) on public.product_costs to authenticated;

create policy suppliers_select on public.suppliers for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('suppliers.view')));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('suppliers.manage')));
create policy suppliers_update on public.suppliers for update to authenticated
  using (pharmacy_id in (select private.writable_pharmacies_with_permission('suppliers.manage')))
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('suppliers.manage')));
grant insert (pharmacy_id, name, contact_name, phone, email, address, tax_id, notes) on public.suppliers to authenticated;
grant update (name, contact_name, phone, email, address, tax_id, notes, status) on public.suppliers to authenticated;

create policy customers_select on public.customers for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('customers.view')));
create policy customers_insert on public.customers for insert to authenticated
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('customers.manage')));
create policy customers_update on public.customers for update to authenticated
  using (pharmacy_id in (select private.writable_pharmacies_with_permission('customers.manage')))
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('customers.manage')));
grant insert (pharmacy_id, name, phone, email, address, notes) on public.customers to authenticated;
grant update (name, phone, email, address, notes, status) on public.customers to authenticated;

------------------------------------------------------------------------------
-- Stock (lecture seule côté client)
------------------------------------------------------------------------------

create policy product_batches_select on public.product_batches for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('stock.view'))
    and branch_id in (select private.accessible_branch_ids())
  );

create policy stock_movements_select on public.stock_movements for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('stock.view'))
    and branch_id in (select private.accessible_branch_ids())
  );

create policy stock_transfers_select on public.stock_transfers for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('stock.view'))
    and (
      from_branch_id in (select private.accessible_branch_ids())
      or to_branch_id in (select private.accessible_branch_ids())
    )
  );

create policy stock_transfer_items_select on public.stock_transfer_items for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id));

create policy inventory_sessions_select on public.inventory_sessions for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('inventory.manage'))
    and branch_id in (select private.accessible_branch_ids())
  );

create policy inventory_items_select on public.inventory_items for select to authenticated
  using (exists (select 1 from public.inventory_sessions s where s.id = session_id));

------------------------------------------------------------------------------
-- Achats
------------------------------------------------------------------------------

create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('purchases.view'))
    and branch_id in (select private.accessible_branch_ids())
  );
create policy purchase_items_select on public.purchase_items for select to authenticated
  using (exists (select 1 from public.purchase_orders po where po.id = purchase_order_id));
create policy purchase_receipts_select on public.purchase_receipts for select to authenticated
  using (exists (select 1 from public.purchase_orders po where po.id = purchase_order_id));
create policy purchase_receipt_items_select on public.purchase_receipt_items for select to authenticated
  using (exists (select 1 from public.purchase_receipts r where r.id = receipt_id));
create policy supplier_invoices_select on public.supplier_invoices for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('purchases.view')));
create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('purchases.view')));

------------------------------------------------------------------------------
-- Caisse et ventes
------------------------------------------------------------------------------

create policy payment_methods_select on public.payment_methods for select to authenticated
  using (pharmacy_id in (select private.member_pharmacy_ids()));
create policy payment_methods_insert on public.payment_methods for insert to authenticated
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')));
create policy payment_methods_update on public.payment_methods for update to authenticated
  using (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')))
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')));
grant insert (pharmacy_id, code, name, kind, currency, is_active, sort_order) on public.payment_methods to authenticated;
grant update (name, is_active, sort_order) on public.payment_methods to authenticated;

create policy exchange_rates_select on public.exchange_rates for select to authenticated
  using (pharmacy_id in (select private.member_pharmacy_ids()));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated
  with check (
    pharmacy_id in (select private.writable_pharmacies_with_permission('exchange_rates.manage'))
    and created_by = (select auth.uid())
  );
grant insert (pharmacy_id, from_currency, to_currency, rate, created_by) on public.exchange_rates to authenticated;

create policy cash_registers_select on public.cash_registers for select to authenticated
  using (branch_id in (select private.accessible_branch_ids()));
create policy cash_registers_insert on public.cash_registers for insert to authenticated
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')));
create policy cash_registers_update on public.cash_registers for update to authenticated
  using (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')))
  with check (pharmacy_id in (select private.writable_pharmacies_with_permission('settings.manage')));
grant insert (pharmacy_id, branch_id, name) on public.cash_registers to authenticated;
grant update (name, status) on public.cash_registers to authenticated;

create policy cash_sessions_select on public.cash_sessions for select to authenticated
  using (
    branch_id in (select private.accessible_branch_ids())
    and (
      pharmacy_id in (select private.pharmacies_with_permission('cash.view_all'))
      or (opened_by = (select auth.uid()) and pharmacy_id in (select private.pharmacies_with_permission('cash.open_close')))
    )
  );
create policy cash_session_balances_select on public.cash_session_balances for select to authenticated
  using (exists (select 1 from public.cash_sessions s where s.id = session_id));

create policy sales_select on public.sales for select to authenticated
  using (
    branch_id in (select private.accessible_branch_ids())
    and (
      pharmacy_id in (select private.pharmacies_with_permission('sales.view_all'))
      or (sold_by = (select auth.uid()) and pharmacy_id in (select private.pharmacies_with_permission('sales.view_own')))
    )
  );
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy payments_select on public.payments for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_returns_select on public.sale_returns for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_return_items_select on public.sale_return_items for select to authenticated
  using (exists (select 1 from public.sale_returns r where r.id = return_id));
-- Le coût des lots vendus est une donnée financière sensible
create policy sale_item_batches_select on public.sale_item_batches for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('reports.financial'))
    or pharmacy_id in (select private.pharmacies_with_permission('stock.view'))
  );

create policy expenses_select on public.expenses for select to authenticated
  using (
    branch_id in (select private.accessible_branch_ids())
    and (
      pharmacy_id in (select private.pharmacies_with_permission('expenses.view'))
      or created_by = (select auth.uid())
    )
  );
create policy expenses_insert on public.expenses for insert to authenticated
  with check (
    pharmacy_id in (select private.writable_pharmacies_with_permission('expenses.create'))
    and branch_id in (select private.accessible_branch_ids())
    and created_by = (select auth.uid())
  );
grant insert (pharmacy_id, branch_id, cash_session_id, category, description, amount, currency, paid_at, created_by)
  on public.expenses to authenticated;

------------------------------------------------------------------------------
-- Plateforme
------------------------------------------------------------------------------

create policy subscription_plans_select_public on public.subscription_plans for select to anon, authenticated
  using (is_active or (select private.is_platform_admin()));
create policy subscription_plans_admin_insert on public.subscription_plans for insert to authenticated
  with check ((select private.is_platform_admin()));
create policy subscription_plans_admin_update on public.subscription_plans for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
grant insert, update on public.subscription_plans to authenticated;

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('billing.view'))
    or (select private.is_platform_admin())
  );

create policy subscription_payments_select on public.subscription_payments for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('billing.view'))
    or (select private.is_platform_admin())
  );

create policy notifications_select on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      user_id is null
      and pharmacy_id in (select private.pharmacies_with_permission('notifications.view'))
      and (branch_id is null or branch_id in (select private.accessible_branch_ids()))
    )
    or (pharmacy_id is null and user_id is null)
  );
create policy notifications_admin_insert on public.notifications for insert to authenticated
  with check ((select private.is_platform_admin()) and pharmacy_id is null and user_id is null);
grant insert (type, severity, title, body, data) on public.notifications to authenticated;

create policy notification_reads_select on public.notification_reads for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_reads_insert on public.notification_reads for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notifications n where n.id = notification_id)
  );
grant insert (notification_id, user_id) on public.notification_reads to authenticated;

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    pharmacy_id in (select private.pharmacies_with_permission('audit.view'))
    or (pharmacy_id is null and (select private.is_platform_admin()))
  );

create policy platform_settings_admin_select on public.platform_settings for select to authenticated
  using ((select private.is_platform_admin()));
create policy platform_settings_admin_insert on public.platform_settings for insert to authenticated
  with check ((select private.is_platform_admin()));
create policy platform_settings_admin_update on public.platform_settings for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
grant insert, update on public.platform_settings to authenticated;

-- Les tables créées plus tard n'héritent d'aucun droit par défaut pour anon
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
