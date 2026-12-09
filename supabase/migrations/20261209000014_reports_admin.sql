-- PharmaGest : contexte de l'espace, tableau de bord, rapports, notifications automatiques,
-- paramètres, dépenses, accès support et administration de la plateforme

------------------------------------------------------------------------------
-- Aides
------------------------------------------------------------------------------

create or replace function private.require_permission(p_pharmacy_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_auth();
  if not private.has_permission(p_pharmacy_id, p_permission) then
    raise exception 'Action non autorisée pour votre rôle.' using errcode = '42501';
  end if;
end;
$$;

-- Succursales visibles : une seule (vérifiée) ou toutes celles accessibles
create or replace function private.report_branches(p_pharmacy_id uuid, p_branch_id uuid)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_branch_id is not null then
    perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
    return next p_branch_id;
    return;
  end if;
  return query select b.id from public.branches b
    where b.pharmacy_id = p_pharmacy_id and b.id in (select private.accessible_branch_ids());
end;
$$;

-- Bornes d'une période en heure locale de la pharmacie
create or replace function private.period_start(p_pharmacy_id uuid, p_day date)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select (p_day::timestamp) at time zone coalesce((select timezone from public.pharmacies where id = p_pharmacy_id), 'Africa/Kinshasa');
$$;

------------------------------------------------------------------------------
-- Contexte de l'espace (utilisé par toutes les pages de l'application)
------------------------------------------------------------------------------

create or replace function public.my_workspaces()
returns table (pharmacy_id uuid, slug text, name text, role_code text, role_name text, pharmacy_status text,
               subscription_status text, trial_ends_at timestamptz, current_period_end timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.name, r.code, r.name, p.status, s.status, s.trial_ends_at, s.current_period_end
  from public.memberships m
  join public.pharmacies p on p.id = m.pharmacy_id
  join public.roles r on r.id = m.role_id
  left join public.subscriptions s on s.pharmacy_id = p.id
  where m.user_id = auth.uid() and m.status = 'active'
  order by p.name;
$$;

create or replace function public.get_workspace(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_p public.pharmacies;
  v_m public.memberships;
  v_role public.roles;
  v_support boolean := false;
begin
  select * into v_p from public.pharmacies where slug = lower(p_slug);
  if v_p.id is null then
    return null;
  end if;
  select * into v_m from public.memberships where pharmacy_id = v_p.id and user_id = v_uid and status = 'active';
  if v_m.id is null then
    v_support := exists (select 1 from public.support_access_grants g
      where g.pharmacy_id = v_p.id and g.admin_user_id = v_uid and g.revoked_at is null and g.expires_at > now())
      and private.is_platform_admin();
    if not v_support then
      return null;
    end if;
  else
    select * into v_role from public.roles where id = v_m.role_id;
  end if;

  return jsonb_build_object(
    'pharmacy', jsonb_build_object('id', v_p.id, 'slug', v_p.slug, 'name', v_p.name, 'status', v_p.status,
      'base_currency', v_p.base_currency, 'secondary_currency', v_p.secondary_currency, 'timezone', v_p.timezone,
      'phone', v_p.phone, 'email', v_p.email, 'address', v_p.address, 'city', v_p.city,
      'license_number', v_p.license_number, 'legal_name', v_p.legal_name, 'tax_id', v_p.tax_id,
      'settings', v_p.settings, 'suspended_reason', v_p.suspended_reason),
    'role', case when v_support then jsonb_build_object('code', 'support', 'name', 'Support (lecture seule)', 'rank', 99)
                 else jsonb_build_object('code', v_role.code, 'name', v_role.name, 'rank', v_role.rank) end,
    'support', v_support,
    'permissions', coalesce((
      select jsonb_agg(pm.code order by pm.code) from public.permissions pm
      where private.has_permission(v_p.id, pm.code)), '[]'::jsonb),
    'writable', private.is_pharmacy_writable(v_p.id) and not v_support,
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'code', b.code, 'is_main', b.is_main, 'status', b.status)
                       order by b.is_main desc, b.name)
      from public.branches b
      where b.pharmacy_id = v_p.id and (v_support or b.id in (select private.accessible_branch_ids()))), '[]'::jsonb),
    'subscription', (
      select jsonb_build_object('status', s.status, 'billing_cycle', s.billing_cycle, 'trial_ends_at', s.trial_ends_at,
        'current_period_end', s.current_period_end, 'plan', jsonb_build_object('code', sp.code, 'name', sp.name,
        'max_branches', sp.max_branches, 'max_users', sp.max_users, 'max_products', sp.max_products))
      from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id where s.pharmacy_id = v_p.id),
    'open_cash_session', (
      select jsonb_build_object('id', cs.id, 'branch_id', cs.branch_id, 'register_id', cs.register_id, 'opened_at', cs.opened_at)
      from public.cash_sessions cs where cs.pharmacy_id = v_p.id and cs.opened_by = v_uid and cs.status = 'open'
      order by cs.opened_at desc limit 1),
    'unread_notifications', (
      select count(*) from public.notifications n
      where n.pharmacy_id = v_p.id and (n.user_id is null or n.user_id = v_uid)
        and (n.branch_id is null or v_support or n.branch_id in (select private.accessible_branch_ids()))
        and not exists (select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = v_uid))
  );
end;
$$;

------------------------------------------------------------------------------
-- Stock agrégé et péremptions
------------------------------------------------------------------------------

create or replace function public.stock_levels(
  p_pharmacy_id uuid,
  p_branch_id uuid default null,
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  product_id uuid, name text, generic_name text, code text, barcode text, dosage text, base_unit text,
  min_stock integer, sale_price numeric, sellable integer, expired integer, quarantined integer,
  next_expiry date, cost_value numeric, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(trim(coalesce(p_query, '')), '');
  v_today date := private.local_today(p_pharmacy_id);
  v_costs boolean := private.has_permission(p_pharmacy_id, 'products.view_costs');
begin
  perform private.require_permission(p_pharmacy_id, 'stock.view');
  return query
  with branches as (select private.report_branches(p_pharmacy_id, p_branch_id) id),
  agg as (
    select p.id, p.name, p.generic_name, p.code, p.barcode, p.dosage, p.base_unit, p.min_stock, p.sale_price,
      coalesce(sum(b.quantity_remaining) filter (where b.status = 'active' and b.expires_on > v_today), 0)::integer sellable,
      coalesce(sum(b.quantity_remaining) filter (where b.expires_on <= v_today), 0)::integer expired,
      coalesce(sum(b.quantity_remaining) filter (where b.status = 'quarantined' and b.expires_on > v_today), 0)::integer quarantined,
      min(b.expires_on) filter (where b.quantity_remaining > 0 and b.expires_on > v_today) next_expiry,
      case when v_costs then coalesce(sum(b.quantity_remaining * b.unit_cost), 0) end cost_value
    from public.products p
    left join public.product_batches b on b.product_id = p.id and b.quantity_remaining > 0
      and b.branch_id in (select id from branches)
    where p.pharmacy_id = p_pharmacy_id and p.status = 'active'
      and (v_q is null or p.name ilike '%' || v_q || '%' or p.generic_name ilike '%' || v_q || '%'
           or p.barcode = v_q or lower(p.code) = lower(v_q))
    group by p.id
  ),
  filtered as (
    select * from agg a
    where case coalesce(p_filter, 'all')
      when 'low' then a.sellable > 0 and a.sellable <= a.min_stock
      when 'out' then a.sellable = 0
      when 'expiring' then a.next_expiry is not null and a.next_expiry <= v_today + 90
      when 'expired' then a.expired > 0
      else true end
  )
  select f.id, f.name, f.generic_name, f.code, f.barcode, f.dosage, f.base_unit, f.min_stock, f.sale_price,
         f.sellable, f.expired, f.quarantined, f.next_expiry, round(f.cost_value, 2), count(*) over ()
  from filtered f
  order by f.name
  limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.expiry_report(
  p_pharmacy_id uuid,
  p_branch_id uuid default null,
  p_days integer default 90,
  p_include_expired boolean default true
)
returns table (
  batch_id uuid, product_id uuid, product_name text, batch_number text, branch_id uuid, branch_name text,
  expires_on date, days_left integer, quantity integer, base_unit text, cost_value numeric, sale_value numeric, status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.local_today(p_pharmacy_id);
  v_costs boolean := private.has_permission(p_pharmacy_id, 'products.view_costs');
begin
  perform private.require_permission(p_pharmacy_id, 'expiry.view');
  return query
  select b.id, p.id, p.name, b.batch_number, br.id, br.name, b.expires_on, (b.expires_on - v_today)::integer,
         b.quantity_remaining, p.base_unit,
         case when v_costs then round(b.quantity_remaining * b.unit_cost, 2) end,
         round(b.quantity_remaining * p.sale_price, 2), b.status
  from public.product_batches b
  join public.products p on p.id = b.product_id
  join public.branches br on br.id = b.branch_id
  where b.pharmacy_id = p_pharmacy_id and b.quantity_remaining > 0
    and b.branch_id in (select private.report_branches(p_pharmacy_id, p_branch_id))
    and b.expires_on <= v_today + greatest(coalesce(p_days, 90), 0)
    and (coalesce(p_include_expired, true) or b.expires_on > v_today)
  order by b.expires_on, p.name;
end;
$$;

------------------------------------------------------------------------------
-- Tableau de bord
------------------------------------------------------------------------------

create or replace function public.dashboard_summary(p_pharmacy_id uuid, p_branch_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.local_today(p_pharmacy_id);
  v_start_today timestamptz := private.period_start(p_pharmacy_id, v_today);
  v_start_month timestamptz := private.period_start(p_pharmacy_id, date_trunc('month', v_today)::date);
  v_costs boolean := private.has_permission(p_pharmacy_id, 'products.view_costs');
  v_sales_all boolean := private.has_permission(p_pharmacy_id, 'sales.view_all') or private.has_permission(p_pharmacy_id, 'reports.view');
  v_thresholds jsonb;
  v_max_threshold integer;
  v_branches uuid[];
  v_result jsonb;
begin
  perform private.require_permission(p_pharmacy_id, 'dashboard.view');
  select coalesce(settings -> 'expiry_thresholds_days', '[7,15,30,60,90]'::jsonb) into v_thresholds
    from public.pharmacies where id = p_pharmacy_id;
  select coalesce(max(value::integer), 90) into v_max_threshold from jsonb_array_elements_text(v_thresholds);

  v_branches := array(select private.report_branches(p_pharmacy_id, p_branch_id));

  with s as (
    select * from public.sales sa
    where sa.pharmacy_id = p_pharmacy_id and sa.branch_id = any (v_branches)
      and sa.status <> 'voided' and sa.sold_at >= v_start_month
      and (v_sales_all or sa.sold_by = auth.uid())
  ),
  returns_ as (
    select r.total, r.created_at from public.sale_returns r join s on s.id = r.sale_id
  ),
  cogs as (
    select s.sold_at, sum((sib.base_quantity - sib.returned_base_quantity) * sib.unit_cost) cost
    from s join public.sale_items si on si.sale_id = s.id join public.sale_item_batches sib on sib.sale_item_id = si.id
    group by s.id, s.sold_at
  ),
  stock as (
    select p.id, p.min_stock,
      coalesce(sum(b.quantity_remaining) filter (where b.status = 'active' and b.expires_on > v_today), 0) sellable
    from public.products p
    left join public.product_batches b on b.product_id = p.id and b.quantity_remaining > 0
      and b.branch_id = any (v_branches)
    where p.pharmacy_id = p_pharmacy_id and p.status = 'active'
    group by p.id
  )
  select jsonb_build_object(
    'currency', (select base_currency from public.pharmacies where id = p_pharmacy_id),
    'today', jsonb_build_object(
      'sales_count', (select count(*) from s where s.sold_at >= v_start_today),
      'revenue', coalesce((select sum(total) from s where s.sold_at >= v_start_today), 0)
                 - coalesce((select sum(total) from returns_ where created_at >= v_start_today), 0),
      'gross_margin', case when v_costs then
          coalesce((select sum(total) from s where s.sold_at >= v_start_today), 0)
          - coalesce((select sum(total) from returns_ where created_at >= v_start_today), 0)
          - coalesce((select sum(cost) from cogs where sold_at >= v_start_today), 0) end),
    'month', jsonb_build_object(
      'sales_count', (select count(*) from s),
      'revenue', coalesce((select sum(total) from s), 0) - coalesce((select sum(total) from returns_), 0),
      'gross_margin', case when v_costs then
          coalesce((select sum(total) from s), 0) - coalesce((select sum(total) from returns_), 0)
          - coalesce((select sum(cost) from cogs), 0) end),
    'last_7_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d::date, 'revenue', coalesce((
        select sum(total) from public.sales x
        where x.pharmacy_id = p_pharmacy_id and x.branch_id = any (v_branches)
          and x.status <> 'voided' and (v_sales_all or x.sold_by = auth.uid())
          and x.sold_at >= private.period_start(p_pharmacy_id, d::date)
          and x.sold_at < private.period_start(p_pharmacy_id, d::date + 1)), 0)) order by d)
      from generate_series((v_today - 6)::timestamp, v_today::timestamp, interval '1 day') d), '[]'::jsonb),
    'stock', jsonb_build_object(
      'products', (select count(*) from stock),
      'low', (select count(*) from stock where sellable > 0 and sellable <= min_stock),
      'out', (select count(*) from stock where sellable = 0),
      'expiring', (select count(*) from public.product_batches b
        where b.pharmacy_id = p_pharmacy_id and b.branch_id = any (v_branches)
          and b.quantity_remaining > 0 and b.expires_on > v_today and b.expires_on <= v_today + v_max_threshold),
      'expiring_30', (select count(*) from public.product_batches b
        where b.pharmacy_id = p_pharmacy_id and b.branch_id = any (v_branches)
          and b.quantity_remaining > 0 and b.expires_on > v_today and b.expires_on <= v_today + 30),
      'expired', (select count(*) from public.product_batches b
        where b.pharmacy_id = p_pharmacy_id and b.branch_id = any (v_branches)
          and b.quantity_remaining > 0 and b.expires_on <= v_today),
      'value', case when v_costs then (select round(coalesce(sum(b.quantity_remaining * b.unit_cost), 0), 2)
        from public.product_batches b where b.pharmacy_id = p_pharmacy_id
          and b.branch_id = any (v_branches) and b.quantity_remaining > 0 and b.expires_on > v_today) end),
    'top_products', coalesce((
      select jsonb_agg(t order by t.revenue desc) from (
        select p.name, sum(si.base_quantity - si.returned_base_quantity) quantity, p.base_unit,
               sum(si.line_total) revenue
        from s join public.sale_items si on si.sale_id = s.id join public.products p on p.id = si.product_id
        group by p.id order by 4 desc limit 5) t), '[]'::jsonb),
    'open_cash_sessions', (select count(*) from public.cash_sessions cs
      where cs.pharmacy_id = p_pharmacy_id and cs.status = 'open' and cs.branch_id = any (v_branches)),
    'pending_transfers', (select count(*) from public.stock_transfers t
      where t.pharmacy_id = p_pharmacy_id and t.status = 'sent' and t.to_branch_id = any (v_branches)),
    'pending_orders', (select count(*) from public.purchase_orders po
      where po.pharmacy_id = p_pharmacy_id and po.status in ('ordered', 'partially_received')
        and po.branch_id = any (v_branches)),
    'has_exchange_rate', exists (select 1 from public.exchange_rates er where er.pharmacy_id = p_pharmacy_id)
  ) into v_result;
  return v_result;
end;
$$;

------------------------------------------------------------------------------
-- Rapports
------------------------------------------------------------------------------

create or replace function public.report_sales(
  p_pharmacy_id uuid,
  p_from date,
  p_to date,
  p_branch_id uuid default null,
  p_group text default 'day'
)
returns table (key text, label text, sales_count bigint, revenue numeric, discounts numeric, refunds numeric, voided_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := private.period_start(p_pharmacy_id, p_from);
  v_to timestamptz := private.period_start(p_pharmacy_id, p_to + 1);
  v_tz text := (select timezone from public.pharmacies where id = p_pharmacy_id);
begin
  perform private.require_permission(p_pharmacy_id, 'reports.view');
  if p_to < p_from or p_to - p_from > 400 then
    raise exception 'Période invalide (400 jours maximum).' using errcode = 'P0001';
  end if;
  return query
  with s as (
    select sa.*, coalesce((select sum(r.total) from public.sale_returns r where r.sale_id = sa.id), 0) refunded
    from public.sales sa
    where sa.pharmacy_id = p_pharmacy_id and sa.sold_at >= v_from and sa.sold_at < v_to
      and sa.branch_id in (select private.report_branches(p_pharmacy_id, p_branch_id))
  ),
  keyed as (
    select case p_group
             when 'user' then s.sold_by::text
             when 'branch' then s.branch_id::text
             else to_char(s.sold_at at time zone v_tz, 'YYYY-MM-DD') end k,
           s.*
    from s
  )
  select k.k,
         max(case p_group
           when 'user' then (select coalesce(pr.full_name, pr.email) from public.profiles pr where pr.id = k.sold_by)
           when 'branch' then (select b.name from public.branches b where b.id = k.branch_id)
           else k.k end),
         count(*) filter (where k.status <> 'voided'),
         coalesce(sum(k.total) filter (where k.status <> 'voided'), 0) - coalesce(sum(k.refunded) filter (where k.status <> 'voided'), 0),
         coalesce(sum(k.discount_total) filter (where k.status <> 'voided'), 0),
         coalesce(sum(k.refunded) filter (where k.status <> 'voided'), 0),
         count(*) filter (where k.status = 'voided')
  from keyed k
  group by k.k
  order by case when p_group in ('user', 'branch') then null else k.k end, 4 desc;
end;
$$;

create or replace function public.report_payment_methods(p_pharmacy_id uuid, p_from date, p_to date, p_branch_id uuid default null)
returns table (method_name text, kind text, currency text, amount_in numeric, amount_out numeric, net numeric, net_in_base numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := private.period_start(p_pharmacy_id, p_from);
  v_to timestamptz := private.period_start(p_pharmacy_id, p_to + 1);
begin
  perform private.require_permission(p_pharmacy_id, 'reports.view');
  return query
  select pm.name, pm.kind, p.currency::text,
         coalesce(sum(p.amount) filter (where p.direction = 'in'), 0),
         coalesce(sum(p.amount) filter (where p.direction = 'out'), 0),
         coalesce(sum(case when p.direction = 'in' then p.amount else -p.amount end), 0),
         coalesce(sum(case when p.direction = 'in' then p.amount_in_sale_currency else -p.amount_in_sale_currency end), 0)
  from public.payments p
  join public.payment_methods pm on pm.id = p.method_id
  join public.sales s on s.id = p.sale_id
  where p.pharmacy_id = p_pharmacy_id and p.created_at >= v_from and p.created_at < v_to
    and s.branch_id in (select private.report_branches(p_pharmacy_id, p_branch_id))
  group by pm.id, pm.name, pm.kind, p.currency
  order by pm.name, p.currency;
end;
$$;

create or replace function public.report_products(
  p_pharmacy_id uuid,
  p_from date,
  p_to date,
  p_branch_id uuid default null,
  p_order text default 'top',
  p_limit integer default 20
)
returns table (product_id uuid, product_name text, base_unit text, quantity bigint, revenue numeric, cost numeric, margin numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := private.period_start(p_pharmacy_id, p_from);
  v_to timestamptz := private.period_start(p_pharmacy_id, p_to + 1);
  v_costs boolean := private.has_permission(p_pharmacy_id, 'products.view_costs');
begin
  perform private.require_permission(p_pharmacy_id, 'reports.view');
  return query
  with lines as (
    select si.product_id, (si.base_quantity - si.returned_base_quantity) qty,
           si.line_total * (si.base_quantity - si.returned_base_quantity) / si.base_quantity revenue,
           (select sum((sib.base_quantity - sib.returned_base_quantity) * sib.unit_cost)
              from public.sale_item_batches sib where sib.sale_item_id = si.id) cost
    from public.sale_items si join public.sales s on s.id = si.sale_id
    where s.pharmacy_id = p_pharmacy_id and s.status <> 'voided' and s.sold_at >= v_from and s.sold_at < v_to
      and s.branch_id in (select private.report_branches(p_pharmacy_id, p_branch_id))
  ),
  agg as (
    select p.id, p.name, p.base_unit, coalesce(sum(l.qty), 0)::bigint qty, round(coalesce(sum(l.revenue), 0), 2) rev,
           round(coalesce(sum(l.cost), 0), 2) cost
    from public.products p left join lines l on l.product_id = p.id
    where p.pharmacy_id = p_pharmacy_id and p.status = 'active'
    group by p.id
  )
  select a.id, a.name, a.base_unit, a.qty, a.rev,
         case when v_costs then a.cost end, case when v_costs then a.rev - a.cost end
  from agg a
  where p_order = 'least' or a.qty > 0
  order by case when p_order = 'least' then a.qty end asc, case when p_order = 'margin' and v_costs then a.rev - a.cost end desc nulls last,
           a.rev desc, a.name
  limit least(greatest(coalesce(p_limit, 20), 1), 500);
end;
$$;

create or replace function public.report_financial(p_pharmacy_id uuid, p_from date, p_to date, p_branch_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := private.period_start(p_pharmacy_id, p_from);
  v_to timestamptz := private.period_start(p_pharmacy_id, p_to + 1);
  v_sales numeric;
  v_returns numeric;
  v_cogs numeric;
  v_expenses numeric;
  v_losses numeric;
  v_purchases numeric;
  v_base text := (select base_currency from public.pharmacies where id = p_pharmacy_id);
  v_branches uuid[];
begin
  perform private.require_permission(p_pharmacy_id, 'reports.financial');
  v_branches := array(select private.report_branches(p_pharmacy_id, p_branch_id));

  select coalesce(sum(total), 0) into v_sales from public.sales
    where pharmacy_id = p_pharmacy_id and status <> 'voided' and sold_at >= v_from and sold_at < v_to
      and branch_id = any (v_branches);
  select coalesce(sum(r.total), 0) into v_returns from public.sale_returns r join public.sales s on s.id = r.sale_id
    where r.pharmacy_id = p_pharmacy_id and r.created_at >= v_from and r.created_at < v_to
      and s.branch_id = any (v_branches);
  select coalesce(sum((sib.base_quantity - sib.returned_base_quantity) * sib.unit_cost), 0) into v_cogs
    from public.sale_item_batches sib join public.sale_items si on si.id = sib.sale_item_id join public.sales s on s.id = si.sale_id
    where s.pharmacy_id = p_pharmacy_id and s.status <> 'voided' and s.sold_at >= v_from and s.sold_at < v_to
      and s.branch_id = any (v_branches);
  -- Dépenses en devise de base uniquement converties au taux du jour pour les autres devises
  select coalesce(sum(e.amount / private.current_rate(p_pharmacy_id, e.currency)), 0) into v_expenses from public.expenses e
    where e.pharmacy_id = p_pharmacy_id and e.status = 'recorded' and e.paid_at >= v_from and e.paid_at < v_to
      and e.branch_id = any (v_branches);
  select coalesce(sum(-m.quantity * m.unit_cost), 0) into v_losses from public.stock_movements m
    where m.pharmacy_id = p_pharmacy_id and m.movement_type in ('loss', 'expiry') and m.created_at >= v_from and m.created_at < v_to
      and m.branch_id = any (v_branches);
  select coalesce(sum(ri.quantity * ri.unit_cost), 0) into v_purchases
    from public.purchase_receipt_items ri join public.purchase_receipts r on r.id = ri.receipt_id
    join public.purchase_orders po on po.id = r.purchase_order_id
    where r.pharmacy_id = p_pharmacy_id and r.received_at >= v_from and r.received_at < v_to
      and po.branch_id = any (v_branches);

  return jsonb_build_object(
    'currency', v_base,
    'gross_sales', round(v_sales, 2),
    'returns', round(v_returns, 2),
    'net_revenue', round(v_sales - v_returns, 2),
    'cogs', round(v_cogs, 2),
    'gross_margin', round(v_sales - v_returns - v_cogs, 2),
    'gross_margin_rate', case when v_sales - v_returns > 0 then round((v_sales - v_returns - v_cogs) * 100 / (v_sales - v_returns), 1) end,
    'expenses', round(v_expenses, 2),
    'losses', round(v_losses, 2),
    'net_result', round(v_sales - v_returns - v_cogs - v_expenses - v_losses, 2),
    'purchases_received', round(v_purchases, 2)
  );
end;
$$;

create or replace function public.report_stock_valuation(p_pharmacy_id uuid, p_branch_id uuid default null)
returns table (branch_name text, product_name text, base_unit text, quantity bigint, cost_value numeric, sale_value numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.local_today(p_pharmacy_id);
begin
  perform private.require_permission(p_pharmacy_id, 'reports.financial');
  return query
  select br.name, p.name, p.base_unit, sum(b.quantity_remaining)::bigint,
         round(sum(b.quantity_remaining * b.unit_cost), 2), round(sum(b.quantity_remaining * p.sale_price), 2)
  from public.product_batches b
  join public.products p on p.id = b.product_id
  join public.branches br on br.id = b.branch_id
  where b.pharmacy_id = p_pharmacy_id and b.quantity_remaining > 0 and b.expires_on > v_today
    and b.branch_id in (select private.report_branches(p_pharmacy_id, p_branch_id))
  group by br.name, p.id
  order by br.name, p.name;
end;
$$;

------------------------------------------------------------------------------
-- Paramètres, taux, dépenses, clients
------------------------------------------------------------------------------

create or replace function public.update_pharmacy_settings(p_pharmacy_id uuid, p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current jsonb;
  v_new jsonb;
  v_thresholds jsonb;
  v_discount numeric;
begin
  perform private.assert_can_write(p_pharmacy_id, 'settings.manage');
  select settings into v_current from public.pharmacies where id = p_pharmacy_id;
  v_new := coalesce(v_current, '{}'::jsonb);

  if p_settings ? 'expiry_thresholds_days' then
    v_thresholds := p_settings -> 'expiry_thresholds_days';
    if jsonb_typeof(v_thresholds) <> 'array' or jsonb_array_length(v_thresholds) = 0 or jsonb_array_length(v_thresholds) > 8
       or exists (select 1 from jsonb_array_elements(v_thresholds) t
                  where jsonb_typeof(t) <> 'number' or (t #>> '{}')::numeric not between 1 and 730
                     or (t #>> '{}')::numeric <> trunc((t #>> '{}')::numeric)) then
      raise exception 'Seuils de péremption invalides (1 à 8 nombres entiers entre 1 et 730 jours).' using errcode = 'P0001';
    end if;
    v_new := jsonb_set(v_new, '{expiry_thresholds_days}',
      (select jsonb_agg(distinct (t #>> '{}')::integer) from jsonb_array_elements(v_thresholds) t));
  end if;
  if p_settings ? 'max_discount_percent' then
    v_discount := (p_settings ->> 'max_discount_percent')::numeric;
    if v_discount is null or v_discount < 0 or v_discount > 100 then
      raise exception 'Remise maximale invalide (0 à 100 %%).' using errcode = 'P0001';
    end if;
    v_new := jsonb_set(v_new, '{max_discount_percent}', to_jsonb(v_discount));
  end if;
  if p_settings ? 'allow_customer_credit' then
    v_new := jsonb_set(v_new, '{allow_customer_credit}', to_jsonb(coalesce((p_settings ->> 'allow_customer_credit')::boolean, false)));
  end if;
  if p_settings ? 'receipt_footer' then
    v_new := jsonb_set(v_new, '{receipt_footer}', to_jsonb(left(coalesce(p_settings ->> 'receipt_footer', ''), 300)));
  end if;
  update public.pharmacies set settings = v_new where id = p_pharmacy_id;
  -- Le mode crédit client suit le paramètre
  if p_settings ? 'allow_customer_credit' then
    update public.payment_methods set is_active = (v_new ->> 'allow_customer_credit')::boolean
      where pharmacy_id = p_pharmacy_id and kind = 'customer_credit';
  end if;
  return v_new;
end;
$$;

create or replace function public.set_exchange_rate(p_pharmacy_id uuid, p_to_currency text, p_rate numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base char(3);
  v_previous numeric;
  v_id uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'exchange_rates.manage');
  select base_currency into v_base from public.pharmacies where id = p_pharmacy_id;
  if p_to_currency is null or upper(p_to_currency) !~ '^[A-Z]{3}$' or upper(p_to_currency) = v_base then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;
  if p_rate is null or p_rate <= 0 or p_rate > 1000000 then
    raise exception 'Taux invalide.' using errcode = 'P0001';
  end if;
  select rate into v_previous from public.exchange_rates
    where pharmacy_id = p_pharmacy_id and from_currency = v_base and to_currency = upper(p_to_currency)
    order by effective_at desc limit 1;
  insert into public.exchange_rates (pharmacy_id, from_currency, to_currency, rate, created_by)
  values (p_pharmacy_id, v_base, upper(p_to_currency), round(p_rate, 6), auth.uid())
  returning id into v_id;
  -- Une variation de plus de 10 % est signalée
  if v_previous is not null and abs(p_rate - v_previous) / v_previous > 0.10 then
    perform private.notify(p_pharmacy_id, null, 'exchange_rate_change', 'warning', 'Forte variation du taux de change',
      format('Le taux %s/%s passe de %s à %s.', v_base, upper(p_to_currency), v_previous, round(p_rate, 6)),
      jsonb_build_object('previous', v_previous, 'rate', p_rate));
  end if;
  return v_id;
end;
$$;

create or replace function public.record_expense(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_category text,
  p_description text,
  p_amount numeric,
  p_currency text,
  p_from_cash boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid;
  v_id uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'expenses.create');
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;
  if coalesce(upper(p_currency), '') !~ '^[A-Z]{3}$' then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;
  if coalesce(p_from_cash, false) then
    select id into v_session from public.cash_sessions
      where branch_id = p_branch_id and opened_by = auth.uid() and status = 'open' limit 1;
    if v_session is null then
      raise exception 'Ouvrez votre caisse pour payer une dépense en espèces.' using errcode = 'P0004';
    end if;
  end if;
  insert into public.expenses (pharmacy_id, branch_id, cash_session_id, category, description, amount, currency, created_by)
  values (p_pharmacy_id, p_branch_id, v_session, trim(p_category), trim(p_description), round(p_amount, 2), upper(p_currency), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cancel_expense(p_expense_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.expenses;
begin
  select * into v_e from public.expenses where id = p_expense_id for update;
  if v_e.id is null then
    raise exception 'Dépense introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_e.pharmacy_id, 'expenses.create');
  if v_e.status <> 'recorded' then
    raise exception 'Dépense déjà annulée.' using errcode = 'P0001';
  end if;
  if v_e.cash_session_id is not null and exists (select 1 from public.cash_sessions where id = v_e.cash_session_id and status = 'closed') then
    raise exception 'La caisse de cette dépense est clôturée.' using errcode = 'P0001';
  end if;
  if v_e.created_by <> auth.uid() and not private.has_permission(v_e.pharmacy_id, 'expenses.view') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez la raison de l''annulation.' using errcode = 'P0001';
  end if;
  update public.expenses set status = 'cancelled', cancelled_reason = trim(p_reason) where id = v_e.id;
end;
$$;

create or replace function public.set_customer_credit_limit(p_customer_id uuid, p_limit numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pharmacy uuid;
begin
  select pharmacy_id into v_pharmacy from public.customers where id = p_customer_id;
  if v_pharmacy is null then
    raise exception 'Client introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_pharmacy, 'customers.manage');
  if not private.has_permission(v_pharmacy, 'settings.manage') and not private.has_permission(v_pharmacy, 'reports.financial') then
    raise exception 'Seul un responsable peut fixer un plafond de crédit.' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 0 then
    raise exception 'Plafond invalide.' using errcode = 'P0001';
  end if;
  update public.customers set credit_limit = round(p_limit, 2) where id = p_customer_id;
end;
$$;

------------------------------------------------------------------------------
-- Notifications
------------------------------------------------------------------------------

create or replace function public.mark_notifications_read(p_pharmacy_id uuid, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_count integer;
begin
  if p_pharmacy_id not in (select private.member_pharmacy_ids()) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  insert into public.notification_reads (notification_id, user_id)
  select n.id, v_uid from public.notifications n
  where n.pharmacy_id = p_pharmacy_id and (n.user_id is null or n.user_id = v_uid)
    and (p_ids is null or n.id = any (p_ids))
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Alertes de stock, péremption et abonnement pour une pharmacie (idempotent grâce aux clés)
create or replace function private.generate_notifications(p_pharmacy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.local_today(p_pharmacy_id);
  v_week text := to_char(v_today, 'IYYY-IW');
  v_thresholds integer[];
  v_r record;
  v_count integer := 0;
  v_t integer;
begin
  select coalesce(nullif(array(select (x)::integer from jsonb_array_elements_text(settings -> 'expiry_thresholds_days') x order by 1), '{}'),
                  array[7, 15, 30, 60, 90])
    into v_thresholds from public.pharmacies where id = p_pharmacy_id;

  -- Stock bas et ruptures, par succursale, une alerte par semaine
  for v_r in
    select p.id product_id, p.name, p.min_stock, p.base_unit, br.id branch_id, br.name branch_name,
      coalesce(sum(b.quantity_remaining) filter (where b.status = 'active' and b.expires_on > v_today), 0) qty,
      exists (select 1 from public.stock_movements m where m.product_id = p.id and m.branch_id = br.id) has_history
    from public.products p
    cross join public.branches br
    left join public.product_batches b on b.product_id = p.id and b.branch_id = br.id and b.quantity_remaining > 0
    where p.pharmacy_id = p_pharmacy_id and br.pharmacy_id = p_pharmacy_id and p.status = 'active' and br.status = 'active'
      and p.min_stock > 0
    group by p.id, br.id
    having coalesce(sum(b.quantity_remaining) filter (where b.status = 'active' and b.expires_on > v_today), 0) <= p.min_stock
  loop
    if v_r.qty = 0 and v_r.has_history then
      perform private.notify(p_pharmacy_id, v_r.branch_id, 'out_of_stock', 'critical', 'Rupture : ' || v_r.name,
        v_r.name || ' est en rupture à ' || v_r.branch_name || '.', jsonb_build_object('product_id', v_r.product_id),
        'out-' || v_r.product_id || '-' || v_r.branch_id || '-' || v_week);
      v_count := v_count + 1;
    elsif v_r.qty > 0 then
      perform private.notify(p_pharmacy_id, v_r.branch_id, 'low_stock', 'warning', 'Stock bas : ' || v_r.name,
        format('%s : %s %s restant(s) à %s (seuil %s).', v_r.name, v_r.qty, v_r.base_unit, v_r.branch_name, v_r.min_stock),
        jsonb_build_object('product_id', v_r.product_id),
        'low-' || v_r.product_id || '-' || v_r.branch_id || '-' || v_week);
      v_count := v_count + 1;
    end if;
  end loop;

  -- Lots proches de la péremption : une alerte par lot et par seuil franchi
  for v_r in
    select b.id, b.batch_number, b.expires_on, b.quantity_remaining, b.branch_id, p.name, p.base_unit,
           (b.expires_on - v_today) days_left
    from public.product_batches b join public.products p on p.id = b.product_id
    where b.pharmacy_id = p_pharmacy_id and b.quantity_remaining > 0
      and b.expires_on <= v_today + v_thresholds[array_upper(v_thresholds, 1)]
  loop
    if v_r.days_left <= 0 then
      perform private.notify(p_pharmacy_id, v_r.branch_id, 'expired', 'critical', 'Lot périmé : ' || v_r.name,
        format('Le lot %s de %s est périmé depuis le %s (%s %s). Retirez-le de la vente.', v_r.batch_number, v_r.name,
               to_char(v_r.expires_on, 'DD/MM/YYYY'), v_r.quantity_remaining, v_r.base_unit),
        jsonb_build_object('batch_id', v_r.id), 'expired-' || v_r.id);
      v_count := v_count + 1;
    else
      select min(t) into v_t from unnest(v_thresholds) t where t >= v_r.days_left;
      if v_t is not null then
        perform private.notify(p_pharmacy_id, v_r.branch_id, 'expiring', case when v_t <= 30 then 'warning' else 'info' end,
          'Péremption proche : ' || v_r.name,
          format('Le lot %s de %s expire le %s (dans %s jours, %s %s).', v_r.batch_number, v_r.name,
                 to_char(v_r.expires_on, 'DD/MM/YYYY'), v_r.days_left, v_r.quantity_remaining, v_r.base_unit),
          jsonb_build_object('batch_id', v_r.id, 'threshold', v_t), 'expiring-' || v_r.id || '-' || v_t);
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  -- Fin d'essai ou d'abonnement dans les 7 jours
  for v_r in
    select s.status, coalesce(case when s.status = 'trialing' then s.trial_ends_at end, s.current_period_end) ends_at
    from public.subscriptions s where s.pharmacy_id = p_pharmacy_id
  loop
    if v_r.ends_at is not null and v_r.ends_at < now() + interval '7 days' then
      perform private.notify(p_pharmacy_id, null, 'subscription_expiring',
        case when v_r.ends_at < now() then 'critical' else 'warning' end,
        case when v_r.ends_at < now() then 'Abonnement expiré' when v_r.status = 'trialing' then 'Fin de l''essai gratuit proche'
             else 'Renouvellement de l''abonnement' end,
        case when v_r.ends_at < now() then 'Votre accès en écriture sera bloqué après la période de grâce. Renouvelez votre abonnement.'
             else 'Votre ' || case when v_r.status = 'trialing' then 'essai' else 'abonnement' end || ' se termine le '
                  || to_char(v_r.ends_at at time zone 'Africa/Kinshasa', 'DD/MM/YYYY') || '.' end,
        '{}'::jsonb, 'sub-' || to_char(v_r.ends_at, 'YYYYMMDD') || '-' || case when v_r.ends_at < now() then 'over' else 'soon' end);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

create or replace function private.generate_all_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_total integer := 0;
begin
  for v_id in select id from public.pharmacies where status = 'active' loop
    v_total := v_total + private.generate_notifications(v_id);
  end loop;
  -- Statut des abonnements arrivés à échéance
  update public.subscriptions set status = 'past_due'
    where status = 'active' and current_period_end < now();
  update public.subscriptions set status = 'expired'
    where status = 'trialing' and trial_ends_at < now() - interval '3 days';
  return v_total;
end;
$$;

-- Permet de rafraîchir les alertes à l'ouverture de l'application (sans attendre la tâche quotidienne)
create or replace function public.refresh_notifications(p_pharmacy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_permission(p_pharmacy_id, 'notifications.view');
  return private.generate_notifications(p_pharmacy_id);
end;
$$;

------------------------------------------------------------------------------
-- Accès support (accordé par la pharmacie, limité et tracé)
------------------------------------------------------------------------------

create or replace function public.grant_support_access(p_pharmacy_id uuid, p_hours integer, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.assert_can_write(p_pharmacy_id, 'settings.manage');
  if p_hours is null or p_hours < 1 or p_hours > 72 then
    raise exception 'Durée invalide (1 à 72 heures).' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Décrivez le problème à résoudre.' using errcode = 'P0001';
  end if;
  insert into public.support_access_grants (pharmacy_id, admin_user_id, granted_by, reason, expires_at)
  select p_pharmacy_id, a.user_id, auth.uid(), trim(p_reason), now() + make_interval(hours => p_hours)
  from public.platform_admins a;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Aucun agent de support n''est disponible.' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, data)
  values (p_pharmacy_id, auth.uid(), 'grant', 'support_access', jsonb_build_object('hours', p_hours, 'reason', trim(p_reason)));
  return v_count;
end;
$$;

create or replace function public.revoke_support_access(p_pharmacy_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_permission(p_pharmacy_id, 'settings.manage');
  update public.support_access_grants set revoked_at = now()
    where pharmacy_id = p_pharmacy_id and revoked_at is null and expires_at > now();
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type)
  values (p_pharmacy_id, auth.uid(), 'revoke', 'support_access');
end;
$$;

------------------------------------------------------------------------------
-- Administration de la plateforme (aucune donnée commerciale des pharmacies)
------------------------------------------------------------------------------

create or replace function private.assert_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_auth();
  if not private.is_platform_admin() then
    raise exception 'Réservé à l''administration de la plateforme.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.admin_platform_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  return jsonb_build_object(
    'pharmacies', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.pharmacies group by status) x),
    'subscriptions', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.subscriptions group by status) x),
    'signups_30d', (select count(*) from public.pharmacies where created_at > now() - interval '30 days'),
    'users', (select count(distinct user_id) from public.memberships where status = 'active'),
    'mrr', (select round(coalesce(sum(case when s.billing_cycle = 'yearly' then sp.price_yearly / 12 else sp.price_monthly end), 0), 2)
            from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id where s.status = 'active'),
    'payments_30d', (select coalesce(sum(amount), 0) from public.subscription_payments
                     where status = 'succeeded' and paid_at > now() - interval '30 days'),
    'trials_ending_7d', (select count(*) from public.subscriptions
                         where status = 'trialing' and trial_ends_at between now() and now() + interval '7 days')
  );
end;
$$;

create or replace function public.admin_pharmacies(p_query text default null, p_status text default null)
returns table (
  id uuid, name text, slug text, city text, phone text, status text, created_at timestamptz, owner_email text,
  plan_code text, plan_name text, subscription_status text, billing_cycle text, trial_ends_at timestamptz,
  current_period_end timestamptz, branches bigint, users bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  perform private.assert_platform_admin();
  return query
  select p.id, p.name, p.slug, p.city, p.phone, p.status, p.created_at,
         (select pr.email from public.memberships m join public.roles r on r.id = m.role_id and r.code = 'owner'
            join public.profiles pr on pr.id = m.user_id where m.pharmacy_id = p.id and m.status = 'active'
            order by m.created_at limit 1),
         sp.code, sp.name, s.status, s.billing_cycle, s.trial_ends_at, s.current_period_end,
         (select count(*) from public.branches b where b.pharmacy_id = p.id and b.status = 'active'),
         (select count(*) from public.memberships m where m.pharmacy_id = p.id and m.status = 'active')
  from public.pharmacies p
  left join public.subscriptions s on s.pharmacy_id = p.id
  left join public.subscription_plans sp on sp.id = s.plan_id
  where (v_q is null or p.name ilike '%' || v_q || '%' or p.slug ilike '%' || v_q || '%' or p.city ilike '%' || v_q || '%')
    and (p_status is null or p.status = p_status or s.status = p_status)
  order by p.created_at desc
  limit 500;
end;
$$;

create or replace function public.admin_set_pharmacy_status(p_pharmacy_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  if p_status not in ('active', 'suspended', 'closed') then
    raise exception 'Statut invalide.' using errcode = 'P0001';
  end if;
  if p_status <> 'active' and char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indiquez la raison.' using errcode = 'P0001';
  end if;
  update public.pharmacies set status = p_status, suspended_reason = case when p_status = 'active' then null else trim(p_reason) end
    where id = p_pharmacy_id;
  if not found then
    raise exception 'Pharmacie introuvable.' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, entity_id, data)
  values (p_pharmacy_id, auth.uid(), 'admin_status', 'pharmacies', p_pharmacy_id::text,
          jsonb_build_object('status', p_status, 'reason', p_reason));
  perform private.notify(p_pharmacy_id, null, 'account_status', case when p_status = 'active' then 'success' else 'critical' end,
    case when p_status = 'active' then 'Compte réactivé' else 'Compte suspendu' end,
    coalesce(nullif(trim(p_reason), ''), 'Statut mis à jour par l''équipe PharmaGest.'));
end;
$$;

create or replace function public.admin_extend_trial(p_pharmacy_id uuid, p_days integer, p_reason text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_end timestamptz;
begin
  perform private.assert_platform_admin();
  if p_days is null or p_days < 1 or p_days > 60 then
    raise exception 'Durée invalide (1 à 60 jours).' using errcode = 'P0001';
  end if;
  update public.subscriptions
    set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days), status = 'trialing'
    where pharmacy_id = p_pharmacy_id and status in ('trialing', 'expired')
    returning trial_ends_at into v_end;
  if v_end is null then
    raise exception 'Seul un essai en cours ou expiré peut être prolongé.' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, data)
  values (p_pharmacy_id, auth.uid(), 'extend_trial', 'subscriptions', jsonb_build_object('days', p_days, 'reason', p_reason));
  return v_end;
end;
$$;

-- Enregistre un paiement réellement reçu (virement, mobile money...) et prolonge l'abonnement
create or replace function public.admin_record_subscription_payment(
  p_pharmacy_id uuid,
  p_plan_code text,
  p_billing_cycle text,
  p_amount numeric,
  p_currency text,
  p_provider text,
  p_reference text,
  p_paid_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.subscriptions;
  v_plan public.subscription_plans;
  v_start timestamptz;
  v_end timestamptz;
  v_id uuid;
begin
  perform private.assert_platform_admin();
  select * into v_plan from public.subscription_plans where code = p_plan_code;
  if v_plan.id is null then
    raise exception 'Formule inconnue.' using errcode = 'P0001';
  end if;
  if p_billing_cycle not in ('monthly', 'yearly') then
    raise exception 'Périodicité invalide.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reference, ''))) < 3 then
    raise exception 'La référence du paiement est obligatoire.' using errcode = 'P0001';
  end if;
  select * into v_sub from public.subscriptions where pharmacy_id = p_pharmacy_id for update;
  if v_sub.id is null then
    raise exception 'Abonnement introuvable.' using errcode = 'P0001';
  end if;
  v_start := greatest(coalesce(case when v_sub.status in ('active', 'past_due') then v_sub.current_period_end end, now()), now());
  v_end := v_start + case when p_billing_cycle = 'yearly' then interval '1 year' else interval '1 month' end;

  insert into public.subscription_payments (pharmacy_id, subscription_id, plan_id, billing_cycle, amount, currency, provider,
                                            provider_reference, status, period_start, period_end, paid_at)
  values (p_pharmacy_id, v_sub.id, v_plan.id, p_billing_cycle, round(p_amount, 2), upper(p_currency), trim(p_provider),
          trim(p_reference), 'succeeded', v_start, v_end, coalesce(p_paid_at, now()))
  returning id into v_id;

  update public.subscriptions
    set plan_id = v_plan.id, billing_cycle = p_billing_cycle, status = 'active',
        current_period_start = v_start, current_period_end = v_end, cancel_at_period_end = false
    where id = v_sub.id;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, entity_id, data)
  values (p_pharmacy_id, auth.uid(), 'record_payment', 'subscription_payments', v_id::text,
          jsonb_build_object('amount', p_amount, 'currency', p_currency, 'provider', p_provider, 'reference', p_reference));
  perform private.notify(p_pharmacy_id, null, 'subscription_paid', 'success', 'Abonnement renouvelé',
    'Merci ! Votre abonnement ' || v_plan.name || ' est actif jusqu''au ' || to_char(v_end at time zone 'Africa/Kinshasa', 'DD/MM/YYYY') || '.');
  return v_id;
exception
  when unique_violation then
    raise exception 'Ce paiement (référence) est déjà enregistré.' using errcode = 'P0001';
end;
$$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  if p_key not in ('trial.days', 'trial.plan', 'subscription.grace_days', 'platform.name', 'billing.instructions') then
    raise exception 'Paramètre inconnu.' using errcode = 'P0001';
  end if;
  insert into public.platform_settings (key, value, updated_by, updated_at) values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, data)
  values (auth.uid(), 'update', 'platform_settings', p_key, jsonb_build_object('value', p_value));
end;
$$;

------------------------------------------------------------------------------
-- Tâche quotidienne (06:00 à Kinshasa)
------------------------------------------------------------------------------

create extension if not exists pg_cron;
select cron.schedule('pharmagest-daily-notifications', '0 5 * * *', 'select private.generate_all_notifications()');

------------------------------------------------------------------------------
-- Droits d'exécution
------------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'my_workspaces', 'get_workspace', 'stock_levels', 'expiry_report', 'dashboard_summary', 'report_sales',
      'report_payment_methods', 'report_products', 'report_financial', 'report_stock_valuation',
      'update_pharmacy_settings', 'set_exchange_rate', 'record_expense', 'cancel_expense', 'set_customer_credit_limit',
      'mark_notifications_read', 'refresh_notifications', 'grant_support_access', 'revoke_support_access',
      'admin_platform_stats', 'admin_pharmacies', 'admin_set_pharmacy_status', 'admin_extend_trial',
      'admin_record_subscription_payment', 'admin_set_setting')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end;
$$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
