-- PharmaGest : caisse, ventes (FEFO), annulations, retours, crédit client
-- Le serveur recalcule tous les prix, remises, conversions et totaux.

create table public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  customer_id uuid not null,
  method_id uuid not null,
  currency char(3) not null,
  amount numeric(14, 2) not null check (amount > 0),
  amount_in_base_currency numeric(14, 2) not null check (amount_in_base_currency > 0),
  cash_session_id uuid,
  reference text check (char_length(reference) <= 120),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (customer_id, pharmacy_id) references public.customers (id, pharmacy_id) on delete restrict,
  foreign key (method_id, pharmacy_id) references public.payment_methods (id, pharmacy_id) on delete restrict,
  foreign key (cash_session_id, pharmacy_id) references public.cash_sessions (id, pharmacy_id) on delete restrict
);
create index customer_payments_customer_idx on public.customer_payments (customer_id, created_at desc);
create index customer_payments_session_idx on public.customer_payments (cash_session_id);
alter table public.customer_payments enable row level security;
revoke all on public.customer_payments from anon;
revoke insert, update, delete on public.customer_payments from authenticated;
create policy customer_payments_select on public.customer_payments for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('customers.view')));
create trigger customer_payments_immutable before update or delete on public.customer_payments
  for each row execute function private.prevent_mutation();

------------------------------------------------------------------------------
-- Taux de change
------------------------------------------------------------------------------

-- Taux en vigueur : 1 unité de devise de base = rate unités de p_currency
create or replace function private.current_rate(p_pharmacy_id uuid, p_currency text)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base char(3);
  v_rate numeric;
begin
  select base_currency into v_base from public.pharmacies where id = p_pharmacy_id;
  if p_currency = v_base then
    return 1;
  end if;
  select rate into v_rate from public.exchange_rates
    where pharmacy_id = p_pharmacy_id and from_currency = v_base and to_currency = p_currency and effective_at <= now()
    order by effective_at desc limit 1;
  if v_rate is null then
    raise exception 'Aucun taux de change % vers % n''est défini. Renseignez-le dans les paramètres.', v_base, p_currency
      using errcode = 'P0001';
  end if;
  return v_rate;
end;
$$;

-- Dette d'un client : ventes à crédit moins remboursements
create or replace function private.customer_balance(p_customer_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select sum(case when p.direction = 'in' then p.amount_in_sale_currency else -p.amount_in_sale_currency end)
    from public.payments p
    join public.payment_methods pm on pm.id = p.method_id and pm.kind = 'customer_credit'
    join public.sales s on s.id = p.sale_id
    where s.customer_id = p_customer_id
  ), 0) - coalesce((
    select sum(cp.amount_in_base_currency) from public.customer_payments cp where cp.customer_id = p_customer_id
  ), 0);
$$;

create or replace function public.customer_balances(p_pharmacy_id uuid)
returns table (customer_id uuid, balance numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission(p_pharmacy_id, 'customers.view') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  return query
  select c.id, private.customer_balance(c.id) from public.customers c where c.pharmacy_id = p_pharmacy_id;
end;
$$;

------------------------------------------------------------------------------
-- Sessions de caisse
------------------------------------------------------------------------------

create or replace function public.open_cash_session(p_register_id uuid, p_opening jsonb default '{}'::jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.cash_registers;
  v_session uuid;
  v_key text;
  v_value numeric;
begin
  select * into v_reg from public.cash_registers where id = p_register_id;
  if v_reg.id is null or v_reg.status <> 'active' then
    raise exception 'Caisse introuvable ou inactive.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_reg.pharmacy_id, 'cash.open_close');
  perform private.assert_branch_access(v_reg.pharmacy_id, v_reg.branch_id);
  if exists (select 1 from public.cash_sessions where register_id = p_register_id and status = 'open') then
    raise exception 'Cette caisse est déjà ouverte.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cash_sessions where opened_by = auth.uid() and branch_id = v_reg.branch_id and status = 'open') then
    raise exception 'Vous avez déjà une caisse ouverte dans cette succursale.' using errcode = 'P0001';
  end if;
  insert into public.cash_sessions (pharmacy_id, branch_id, register_id, opened_by)
  values (v_reg.pharmacy_id, v_reg.branch_id, v_reg.id, auth.uid())
  returning id into v_session;
  for v_key, v_value in select key, value::numeric from jsonb_each_text(coalesce(p_opening, '{}'::jsonb)) loop
    if v_value < 0 or v_key !~ '^[A-Z]{3}$' then
      raise exception 'Fonds de caisse invalide.' using errcode = 'P0001';
    end if;
    insert into public.cash_session_balances (session_id, pharmacy_id, currency, opening_amount)
    values (v_session, v_reg.pharmacy_id, v_key, round(v_value, 2));
  end loop;
  return v_session;
end;
$$;

-- Espèces attendues par devise : fonds + encaissements - remboursements - dépenses
create or replace function private.cash_expected(p_session_id uuid)
returns table (currency text, opening numeric, cash_in numeric, cash_out numeric, expenses numeric, expected numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with currencies as (
    select b.currency::text c from public.cash_session_balances b where b.session_id = p_session_id
    union select p.currency::text from public.payments p join public.payment_methods pm on pm.id = p.method_id and pm.kind = 'cash'
      where p.cash_session_id = p_session_id
    union select cp.currency::text from public.customer_payments cp join public.payment_methods pm on pm.id = cp.method_id and pm.kind = 'cash'
      where cp.cash_session_id = p_session_id
    union select e.currency::text from public.expenses e where e.cash_session_id = p_session_id and e.status = 'recorded'
  )
  select c,
    coalesce((select opening_amount from public.cash_session_balances b where b.session_id = p_session_id and b.currency = c), 0),
    coalesce((select sum(p.amount) from public.payments p join public.payment_methods pm on pm.id = p.method_id and pm.kind = 'cash'
              where p.cash_session_id = p_session_id and p.currency = c and p.direction = 'in'), 0)
      + coalesce((select sum(cp.amount) from public.customer_payments cp join public.payment_methods pm on pm.id = cp.method_id and pm.kind = 'cash'
              where cp.cash_session_id = p_session_id and cp.currency = c), 0),
    coalesce((select sum(p.amount) from public.payments p join public.payment_methods pm on pm.id = p.method_id and pm.kind = 'cash'
              where p.cash_session_id = p_session_id and p.currency = c and p.direction = 'out'), 0),
    coalesce((select sum(e.amount) from public.expenses e where e.cash_session_id = p_session_id and e.currency = c and e.status = 'recorded'), 0),
    0::numeric
  from currencies;
$$;

create or replace function public.cash_session_summary(p_session_id uuid)
returns table (currency text, opening numeric, cash_in numeric, cash_out numeric, expenses numeric, expected numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s public.cash_sessions;
begin
  select * into v_s from public.cash_sessions where id = p_session_id;
  if v_s.id is null or not (
    private.has_permission(v_s.pharmacy_id, 'cash.view_all')
    or (v_s.opened_by = auth.uid() and private.has_permission(v_s.pharmacy_id, 'cash.open_close'))
  ) then
    raise exception 'Session introuvable.' using errcode = '42501';
  end if;
  return query
  select e.currency, e.opening, e.cash_in, e.cash_out, e.expenses,
         e.opening + e.cash_in - e.cash_out - e.expenses
  from private.cash_expected(p_session_id) e;
end;
$$;

create or replace function public.close_cash_session(p_session_id uuid, p_counted jsonb, p_notes text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.cash_sessions;
  v_row record;
  v_counted numeric;
  v_result jsonb := '[]'::jsonb;
  v_has_gap boolean := false;
begin
  select * into v_s from public.cash_sessions where id = p_session_id for update;
  if v_s.id is null or v_s.status <> 'open' then
    raise exception 'Session de caisse introuvable ou déjà fermée.' using errcode = 'P0001';
  end if;
  if v_s.opened_by <> auth.uid() then
    perform private.assert_can_write(v_s.pharmacy_id, 'cash.view_all');
  else
    perform private.assert_can_write(v_s.pharmacy_id, 'cash.open_close');
  end if;
  for v_row in select * from public.cash_session_summary(p_session_id) loop
    v_counted := (p_counted ->> v_row.currency)::numeric;
    if v_counted is null or v_counted < 0 then
      raise exception 'Indiquez le montant compté en %.', v_row.currency using errcode = 'P0001';
    end if;
    insert into public.cash_session_balances (session_id, pharmacy_id, currency, opening_amount, expected_amount, counted_amount)
    values (p_session_id, v_s.pharmacy_id, v_row.currency, v_row.opening, round(v_row.expected, 2), round(v_counted, 2))
    on conflict (session_id, currency) do update
      set expected_amount = excluded.expected_amount, counted_amount = excluded.counted_amount;
    if round(v_counted, 2) <> round(v_row.expected, 2) then
      v_has_gap := true;
    end if;
    v_result := v_result || jsonb_build_object('currency', v_row.currency, 'expected', round(v_row.expected, 2),
                                               'counted', round(v_counted, 2), 'difference', round(v_counted - v_row.expected, 2));
  end loop;
  update public.cash_sessions
    set status = 'closed', closed_by = auth.uid(), closed_at = now(), closing_notes = nullif(trim(p_notes), '')
    where id = p_session_id;
  perform private.notify(v_s.pharmacy_id, v_s.branch_id, 'cash_closed', case when v_has_gap then 'warning' else 'info' end,
    case when v_has_gap then 'Caisse fermée avec écart' else 'Caisse fermée' end,
    (select coalesce(full_name, email) from public.profiles where id = v_s.opened_by) || ' a clôturé sa caisse.',
    jsonb_build_object('cash_session_id', p_session_id, 'balances', v_result));
  return v_result;
end;
$$;

------------------------------------------------------------------------------
-- Vente
------------------------------------------------------------------------------

create or replace function public.create_sale(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_client_request_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_customer_id uuid default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_existing public.sales;
  v_pharmacy public.pharmacies;
  v_session uuid;
  v_sale uuid;
  v_item jsonb;
  v_product public.products;
  v_unit public.product_units;
  v_qty integer;
  v_base_qty integer;
  v_factor integer;
  v_unit_name text;
  v_price numeric;
  v_discount numeric;
  v_line numeric;
  v_subtotal numeric := 0;
  v_discount_total numeric := 0;
  v_total numeric;
  v_sale_item uuid;
  v_need integer;
  v_take integer;
  v_batch record;
  v_today date;
  v_pay jsonb;
  v_method public.payment_methods;
  v_currency text;
  v_rate numeric;
  v_amount numeric;
  v_in_sale numeric;
  v_paid numeric := 0;
  v_cash_paid numeric := 0;
  v_credit numeric := 0;
  v_change numeric;
  v_change_currency text;
  v_change_amount numeric := 0;
  v_max_discount numeric;
  v_number text;
  v_lines jsonb := '[]'::jsonb;
begin
  if p_client_request_id is null then
    raise exception 'Identifiant de requête manquant.' using errcode = 'P0001';
  end if;

  -- Idempotence : une même requête rejouée renvoie la vente déjà enregistrée
  select * into v_existing from public.sales where pharmacy_id = p_pharmacy_id and client_request_id = p_client_request_id;
  if v_existing.id is not null then
    if v_existing.sold_by <> v_uid then
      raise exception 'Requête déjà utilisée.' using errcode = '42501';
    end if;
    return jsonb_build_object('sale_id', v_existing.id, 'number', v_existing.number, 'total', v_existing.total,
                              'change', v_existing.change_given, 'currency', v_existing.currency, 'duplicate', true);
  end if;

  perform private.assert_can_write(p_pharmacy_id, 'sales.create');
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  select * into v_pharmacy from public.pharmacies where id = p_pharmacy_id;
  v_today := private.local_today(p_pharmacy_id);
  v_max_discount := coalesce((v_pharmacy.settings ->> 'max_discount_percent')::numeric, 0);

  select id into v_session from public.cash_sessions
    where branch_id = p_branch_id and opened_by = v_uid and status = 'open' limit 1;
  if v_session is null then
    raise exception 'Ouvrez votre caisse avant d''encaisser.' using errcode = 'P0004';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Le panier est vide.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_payments) <> 'array' or jsonb_array_length(p_payments) = 0 then
    raise exception 'Choisissez un mode de paiement.' using errcode = 'P0001';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and pharmacy_id = p_pharmacy_id and status = 'active') then
    raise exception 'Client introuvable.' using errcode = 'P0001';
  end if;

  v_number := private.next_document_number(p_pharmacy_id, 'sale', 'V');
  insert into public.sales (pharmacy_id, branch_id, cash_session_id, number, client_request_id, customer_id, currency,
                            subtotal, discount_total, total, sold_by, notes)
  values (p_pharmacy_id, p_branch_id, v_session, v_number, p_client_request_id, p_customer_id, v_pharmacy.base_currency,
          0, 0, 0, v_uid, nullif(trim(p_notes), ''))
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.products
      where id = (v_item ->> 'product_id')::uuid and pharmacy_id = p_pharmacy_id;
    if v_product.id is null or v_product.status <> 'active' then
      raise exception 'Produit introuvable ou archivé.' using errcode = 'P0001';
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantité invalide pour %.', v_product.name using errcode = 'P0001';
    end if;

    v_unit := null;
    if nullif(v_item ->> 'unit_id', '') is not null then
      select * into v_unit from public.product_units where id = (v_item ->> 'unit_id')::uuid and product_id = v_product.id;
      if v_unit.id is null then
        raise exception 'Conditionnement invalide pour %.', v_product.name using errcode = 'P0001';
      end if;
      v_factor := v_unit.factor;
      v_unit_name := v_unit.name;
      v_price := coalesce(v_unit.sale_price, v_product.sale_price * v_unit.factor);
    else
      v_factor := 1;
      v_unit_name := v_product.base_unit;
      v_price := v_product.sale_price;
    end if;
    v_price := round(v_price, 2);
    v_base_qty := v_qty * v_factor;

    v_discount := round(coalesce((v_item ->> 'discount')::numeric, 0), 2);
    if v_discount < 0 then
      raise exception 'Remise invalide.' using errcode = 'P0001';
    end if;
    if v_discount > 0 then
      if not private.has_permission(p_pharmacy_id, 'sales.discount') then
        raise exception 'Vous n''êtes pas autorisé à accorder des remises.' using errcode = '42501';
      end if;
      if v_discount > round(v_price * v_qty * v_max_discount / 100, 2) then
        raise exception 'Remise supérieure au maximum autorisé (% %%).', v_max_discount using errcode = 'P0001';
      end if;
    end if;
    v_line := round(v_price * v_qty, 2) - v_discount;

    insert into public.sale_items (pharmacy_id, sale_id, product_id, unit_id, unit_name, unit_factor, quantity, base_quantity,
                                   unit_price, discount_amount, line_total)
    values (p_pharmacy_id, v_sale, v_product.id, v_unit.id, v_unit_name, v_factor, v_qty, v_base_qty, v_price, v_discount, v_line)
    returning id into v_sale_item;

    -- FEFO : lots non périmés, date d'expiration la plus proche d'abord
    v_need := v_base_qty;
    for v_batch in
      select id, quantity_remaining, unit_cost from public.product_batches
      where branch_id = p_branch_id and product_id = v_product.id and quantity_remaining > 0
        and status = 'active' and expires_on > v_today
      order by expires_on, received_at
      for update
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_batch.quantity_remaining);
      perform private.apply_stock_movement(v_batch.id, -v_take, 'sale', 'sale', v_sale, 'Vente ' || v_number);
      insert into public.sale_item_batches (pharmacy_id, sale_item_id, batch_id, base_quantity, unit_cost)
      values (p_pharmacy_id, v_sale_item, v_batch.id, v_take, v_batch.unit_cost);
      v_need := v_need - v_take;
    end loop;
    if v_need > 0 then
      raise exception 'Stock vendable insuffisant pour % (manque % %).', v_product.name, v_need, v_product.base_unit
        using errcode = 'P0003';
    end if;

    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
    v_discount_total := v_discount_total + v_discount;
    v_lines := v_lines || jsonb_build_object('name', v_product.name, 'quantity', v_qty, 'unit', v_unit_name,
                                             'unit_price', v_price, 'discount', v_discount, 'total', v_line);
  end loop;
  v_total := v_subtotal - v_discount_total;

  for v_pay in select * from jsonb_array_elements(p_payments) loop
    select * into v_method from public.payment_methods
      where id = (v_pay ->> 'method_id')::uuid and pharmacy_id = p_pharmacy_id and is_active;
    if v_method.id is null then
      raise exception 'Mode de paiement indisponible.' using errcode = 'P0001';
    end if;
    v_currency := coalesce(v_method.currency, nullif(v_pay ->> 'currency', ''), v_pharmacy.base_currency);
    if v_currency !~ '^[A-Z]{3}$' then
      raise exception 'Devise invalide.' using errcode = 'P0001';
    end if;
    v_amount := round((v_pay ->> 'amount')::numeric, 2);
    if v_amount is null or v_amount <= 0 then
      raise exception 'Montant de paiement invalide.' using errcode = 'P0001';
    end if;
    v_rate := private.current_rate(p_pharmacy_id, v_currency);
    v_in_sale := round(v_amount / v_rate, 2);
    if v_in_sale <= 0 then
      raise exception 'Montant de paiement trop faible.' using errcode = 'P0001';
    end if;

    if v_method.kind = 'customer_credit' then
      if p_customer_id is null then
        raise exception 'Choisissez le client pour une vente à crédit.' using errcode = 'P0001';
      end if;
      if not coalesce((v_pharmacy.settings ->> 'allow_customer_credit')::boolean, false) then
        raise exception 'Le crédit client n''est pas activé.' using errcode = 'P0001';
      end if;
      v_credit := v_credit + v_in_sale;
    end if;
    if v_method.kind = 'cash' then
      v_cash_paid := v_cash_paid + v_in_sale;
    end if;
    v_paid := v_paid + v_in_sale;

    insert into public.payments (pharmacy_id, sale_id, method_id, direction, currency, amount, exchange_rate,
                                 amount_in_sale_currency, reference, cash_session_id, created_by)
    values (p_pharmacy_id, v_sale, v_method.id, 'in', v_currency, v_amount, v_rate, v_in_sale,
            nullif(trim(v_pay ->> 'reference'), ''), v_session, v_uid);
  end loop;

  if v_credit > 0 and private.customer_balance(p_customer_id) > (select credit_limit from public.customers where id = p_customer_id) then
    raise exception 'Plafond de crédit du client dépassé.' using errcode = 'P0001';
  end if;
  -- Tolérance d'un centime pour les arrondis de conversion
  if v_paid < v_total - 0.01 then
    raise exception 'Paiement insuffisant : % encaissé pour un total de %.', v_paid, v_total using errcode = 'P0001';
  end if;
  v_change := greatest(v_paid - v_total, 0);
  if v_change > v_cash_paid then
    raise exception 'La monnaie ne peut être rendue que sur un paiement en espèces.' using errcode = 'P0001';
  end if;

  -- La monnaie rendue sort de la caisse : en devise de base si possible, sinon dans la devise reçue
  if v_change > 0 then
    select * into v_method from public.payment_methods
      where pharmacy_id = p_pharmacy_id and kind = 'cash' and is_active and currency = v_pharmacy.base_currency
      order by sort_order limit 1;
    if v_method.id is null then
      select pm.* into v_method from public.payments p join public.payment_methods pm on pm.id = p.method_id
        where p.sale_id = v_sale and pm.kind = 'cash' limit 1;
    end if;
    v_change_currency := coalesce(v_method.currency, v_pharmacy.base_currency);
    v_rate := private.current_rate(p_pharmacy_id, v_change_currency);
    v_change_amount := round(v_change * v_rate, case when v_change_currency = 'CDF' then 0 else 2 end);
    if v_change_amount > 0 then
      insert into public.payments (pharmacy_id, sale_id, method_id, direction, currency, amount, exchange_rate,
                                   amount_in_sale_currency, reference, cash_session_id, created_by)
      values (p_pharmacy_id, v_sale, v_method.id, 'out', v_change_currency, v_change_amount, v_rate, v_change,
              'Monnaie rendue', v_session, v_uid);
    end if;
  end if;

  update public.sales
    set subtotal = v_subtotal, discount_total = v_discount_total, total = v_total, amount_paid = v_paid, change_given = v_change
    where id = v_sale;

  return jsonb_build_object('sale_id', v_sale, 'number', v_number, 'total', v_total, 'change', v_change,
                            'change_amount', v_change_amount, 'change_currency', v_change_currency,
                            'currency', v_pharmacy.base_currency, 'duplicate', false, 'lines', v_lines);
end;
$$;

------------------------------------------------------------------------------
-- Annulation et retours (opérations inverses tracées)
------------------------------------------------------------------------------

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_sale public.sales;
  v_alloc record;
  v_pay record;
  v_session uuid;
  v_voids_today integer;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Vente introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_sale.pharmacy_id, 'sales.void');
  perform private.assert_branch_access(v_sale.pharmacy_id, v_sale.branch_id);
  if v_sale.status <> 'completed' then
    raise exception 'Seule une vente non annulée et sans retour peut être annulée.' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez la raison de l''annulation.' using errcode = 'P0001';
  end if;

  for v_alloc in
    select sib.batch_id, sib.base_quantity from public.sale_item_batches sib
    join public.sale_items si on si.id = sib.sale_item_id where si.sale_id = v_sale.id
  loop
    perform private.apply_stock_movement(v_alloc.batch_id, v_alloc.base_quantity, 'sale_void', 'sale', v_sale.id,
                                         'Annulation ' || v_sale.number);
  end loop;

  select id into v_session from public.cash_sessions
    where branch_id = v_sale.branch_id and opened_by = v_uid and status = 'open' limit 1;
  if v_session is null and exists (
    select 1 from public.payments p join public.payment_methods pm on pm.id = p.method_id
    where p.sale_id = v_sale.id and pm.kind = 'cash') then
    raise exception 'Ouvrez votre caisse pour rendre les espèces de cette vente.' using errcode = 'P0004';
  end if;
  -- Chaque paiement (y compris la monnaie rendue) est contre-passé
  for v_pay in select * from public.payments where sale_id = v_sale.id loop
    insert into public.payments (pharmacy_id, sale_id, method_id, direction, currency, amount, exchange_rate,
                                 amount_in_sale_currency, reference, cash_session_id, created_by)
    values (v_sale.pharmacy_id, v_sale.id, v_pay.method_id, case when v_pay.direction = 'in' then 'out' else 'in' end,
            v_pay.currency, v_pay.amount, v_pay.exchange_rate,
            v_pay.amount_in_sale_currency, 'Annulation ' || v_sale.number, v_session, v_uid);
  end loop;

  update public.sales set status = 'voided', voided_by = v_uid, voided_at = now(), void_reason = trim(p_reason) where id = v_sale.id;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, entity_id, data)
  values (v_sale.pharmacy_id, v_uid, 'void', 'sales', v_sale.id::text, jsonb_build_object('number', v_sale.number, 'reason', p_reason, 'total', v_sale.total));

  -- Activité inhabituelle : nombreuses annulations dans la journée
  select count(*) into v_voids_today from public.sales
    where voided_by = v_uid and pharmacy_id = v_sale.pharmacy_id
      and voided_at >= date_trunc('day', now() at time zone 'Africa/Kinshasa') at time zone 'Africa/Kinshasa';
  if v_voids_today >= 3 then
    perform private.notify(v_sale.pharmacy_id, v_sale.branch_id, 'unusual_activity', 'critical', 'Activité inhabituelle',
      (select coalesce(full_name, email) from public.profiles where id = v_uid) || ' a annulé ' || v_voids_today || ' ventes aujourd''hui.',
      jsonb_build_object('user_id', v_uid),
      'voids-' || v_uid || '-' || to_char(now() at time zone 'Africa/Kinshasa', 'YYYY-MM-DD') || '-' || v_voids_today);
  end if;
end;
$$;

-- Retour partiel ou total : p_items = [{sale_item_id, quantity}] en unités de vente
create or replace function public.return_sale(
  p_sale_id uuid,
  p_client_request_id uuid,
  p_items jsonb,
  p_reason text,
  p_refund_method_id uuid,
  p_restock boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_sale public.sales;
  v_return uuid;
  v_existing uuid;
  v_item jsonb;
  v_si public.sale_items;
  v_qty integer;
  v_base integer;
  v_need integer;
  v_take integer;
  v_alloc record;
  v_amount numeric;
  v_total numeric := 0;
  v_method public.payment_methods;
  v_session uuid;
  v_today date;
  v_restock boolean;
  v_currency text;
  v_rate numeric;
begin
  select id into v_existing from public.sale_returns where client_request_id = p_client_request_id;
  if v_existing is not null then
    return jsonb_build_object('return_id', v_existing, 'duplicate', true);
  end if;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Vente introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_sale.pharmacy_id, 'sales.refund');
  perform private.assert_branch_access(v_sale.pharmacy_id, v_sale.branch_id);
  if v_sale.status not in ('completed', 'partially_refunded') then
    raise exception 'Cette vente ne peut plus faire l''objet d''un retour.' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez la raison du retour.' using errcode = 'P0001';
  end if;
  select * into v_method from public.payment_methods
    where id = p_refund_method_id and pharmacy_id = v_sale.pharmacy_id and kind <> 'customer_credit';
  if v_method.id is null then
    raise exception 'Mode de remboursement invalide.' using errcode = 'P0001';
  end if;
  v_today := private.local_today(v_sale.pharmacy_id);
  select id into v_session from public.cash_sessions
    where branch_id = v_sale.branch_id and opened_by = v_uid and status = 'open' limit 1;
  if v_method.kind = 'cash' and v_session is null then
    raise exception 'Ouvrez votre caisse pour rembourser en espèces.' using errcode = 'P0004';
  end if;

  insert into public.sale_returns (pharmacy_id, sale_id, number, client_request_id, reason, total, created_by)
  values (v_sale.pharmacy_id, v_sale.id, private.next_document_number(v_sale.pharmacy_id, 'sale_return', 'RET'),
          p_client_request_id, trim(p_reason), 0, v_uid)
  returning id into v_return;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_si from public.sale_items where id = (v_item ->> 'sale_item_id')::uuid and sale_id = v_sale.id for update;
    if v_si.id is null then
      raise exception 'Ligne de vente introuvable.' using errcode = 'P0001';
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      continue;
    end if;
    v_base := v_qty * v_si.unit_factor;
    if v_base > v_si.base_quantity - v_si.returned_base_quantity then
      raise exception 'Quantité retournée supérieure à la quantité vendue restante.' using errcode = 'P0001';
    end if;
    v_amount := round(v_si.line_total * v_base / v_si.base_quantity, 2);
    v_need := v_base;
    for v_alloc in
      select sib.id, sib.batch_id, sib.base_quantity - sib.returned_base_quantity as available, b.expires_on
      from public.sale_item_batches sib join public.product_batches b on b.id = sib.batch_id
      where sib.sale_item_id = v_si.id and sib.base_quantity > sib.returned_base_quantity
      order by b.expires_on desc
      for update of sib
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_alloc.available);
      -- Un produit retourné périmé ou non réutilisable n'est pas remis en stock
      v_restock := coalesce(p_restock, true) and v_alloc.expires_on > v_today;
      if v_restock then
        perform private.apply_stock_movement(v_alloc.batch_id, v_take, 'sale_return', 'sale_return', v_return, trim(p_reason));
      end if;
      update public.sale_item_batches set returned_base_quantity = returned_base_quantity + v_take where id = v_alloc.id;
      insert into public.sale_return_items (pharmacy_id, return_id, sale_item_id, batch_id, base_quantity, amount, restocked)
      values (v_sale.pharmacy_id, v_return, v_si.id, v_alloc.batch_id, v_take,
              round(v_amount * v_take / v_base, 2), v_restock);
      v_need := v_need - v_take;
    end loop;
    update public.sale_items set returned_base_quantity = returned_base_quantity + v_base where id = v_si.id;
    v_total := v_total + v_amount;
  end loop;

  if v_total = 0 then
    raise exception 'Aucun article retourné.' using errcode = 'P0001';
  end if;
  update public.sale_returns set total = v_total where id = v_return;
  v_currency := coalesce(v_method.currency, v_sale.currency);
  v_rate := private.current_rate(v_sale.pharmacy_id, v_currency);
  insert into public.payments (pharmacy_id, sale_id, method_id, direction, currency, amount, exchange_rate,
                               amount_in_sale_currency, reference, cash_session_id, created_by)
  values (v_sale.pharmacy_id, v_sale.id, v_method.id, 'out', v_currency,
          round(v_total * v_rate, case when v_currency = 'CDF' then 0 else 2 end), v_rate, v_total,
          'Retour', v_session, v_uid);
  update public.sales
    set status = case when exists (
          select 1 from public.sale_items where sale_id = v_sale.id and returned_base_quantity < base_quantity
        ) then 'partially_refunded' else 'refunded' end
    where id = v_sale.id;
  return jsonb_build_object('return_id', v_return, 'total', v_total, 'duplicate', false);
end;
$$;

-- Remboursement d'une dette client
create or replace function public.record_customer_payment(
  p_customer_id uuid,
  p_method_id uuid,
  p_amount numeric,
  p_currency text default null,
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_customer public.customers;
  v_method public.payment_methods;
  v_currency text;
  v_rate numeric;
  v_session uuid;
  v_id uuid;
begin
  select * into v_customer from public.customers where id = p_customer_id;
  if v_customer.id is null then
    raise exception 'Client introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_customer.pharmacy_id, 'customers.manage');
  select * into v_method from public.payment_methods
    where id = p_method_id and pharmacy_id = v_customer.pharmacy_id and is_active and kind <> 'customer_credit';
  if v_method.id is null then
    raise exception 'Mode de paiement invalide.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;
  v_currency := coalesce(v_method.currency, p_currency, (select base_currency from public.pharmacies where id = v_customer.pharmacy_id));
  v_rate := private.current_rate(v_customer.pharmacy_id, v_currency);
  select id into v_session from public.cash_sessions where opened_by = v_uid and pharmacy_id = v_customer.pharmacy_id and status = 'open' limit 1;
  if v_method.kind = 'cash' and v_session is null then
    raise exception 'Ouvrez votre caisse pour encaisser en espèces.' using errcode = 'P0004';
  end if;
  if round(p_amount / v_rate, 2) > private.customer_balance(p_customer_id) + 0.01 then
    raise exception 'Le montant dépasse la dette du client.' using errcode = 'P0001';
  end if;
  insert into public.customer_payments (pharmacy_id, customer_id, method_id, currency, amount, amount_in_base_currency,
                                        cash_session_id, reference, created_by)
  values (v_customer.pharmacy_id, v_customer.id, v_method.id, v_currency, round(p_amount, 2), round(p_amount / v_rate, 2),
          v_session, nullif(trim(p_reference), ''), v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

------------------------------------------------------------------------------
-- Recherche caisse : produits vendables avec stock non périmé
------------------------------------------------------------------------------

create or replace function public.pos_search_products(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_query text,
  p_limit integer default 20
)
returns table (
  product_id uuid, name text, generic_name text, dosage text, dosage_form text, barcode text, base_unit text,
  sale_price numeric, requires_prescription boolean, available integer, next_expiry date, units jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := trim(coalesce(p_query, ''));
  v_today date := private.local_today(p_pharmacy_id);
begin
  if not private.has_permission(p_pharmacy_id, 'sales.create') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  return query
  select p.id, p.name, p.generic_name, p.dosage, p.dosage_form, p.barcode, p.base_unit, p.sale_price, p.requires_prescription,
         coalesce(st.qty, 0)::integer, st.next_expiry,
         coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'factor', u.factor,
                    'sale_price', coalesce(u.sale_price, p.sale_price * u.factor), 'barcode', u.barcode,
                    'is_default', u.is_default_sale) order by u.factor)
                   from public.product_units u where u.product_id = p.id), '[]'::jsonb)
  from public.products p
  left join lateral (
    select sum(b.quantity_remaining) qty, min(b.expires_on) next_expiry
    from public.product_batches b
    where b.product_id = p.id and b.branch_id = p_branch_id and b.quantity_remaining > 0
      and b.status = 'active' and b.expires_on > v_today
  ) st on true
  where p.pharmacy_id = p_pharmacy_id and p.status = 'active'
    and (
      v_q = ''
      or p.barcode = v_q
      or exists (select 1 from public.product_units u where u.product_id = p.id and u.barcode = v_q)
      or lower(p.code) = lower(v_q)
      or p.name ilike '%' || v_q || '%'
      or p.generic_name ilike '%' || v_q || '%'
    )
  order by (p.barcode = v_q) desc nulls last, coalesce(st.qty, 0) > 0 desc, p.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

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
      'customer_balances', 'open_cash_session', 'cash_session_summary', 'close_cash_session', 'create_sale',
      'void_sale', 'return_sale', 'record_customer_payment', 'pos_search_products')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end;
$$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
