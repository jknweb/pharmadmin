-- PharmaGest : opérations de stock, achats, transferts et inventaires
-- Toutes les fonctions sont transactionnelles : en cas d'erreur, rien n'est enregistré.

------------------------------------------------------------------------------
-- Noyau : mouvement de stock sur un lot (verrouillage de ligne)
------------------------------------------------------------------------------

create or replace function private.local_today(p_pharmacy_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce((select timezone from public.pharmacies where id = p_pharmacy_id), 'Africa/Kinshasa'))::date;
$$;

create or replace function private.apply_stock_movement(
  p_batch_id uuid,
  p_delta integer,
  p_type text,
  p_reference_type text,
  p_reference_id uuid,
  p_reason text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.product_batches;
  v_new integer;
begin
  if p_delta = 0 then
    return null;
  end if;
  select * into v_batch from public.product_batches where id = p_batch_id for update;
  if v_batch.id is null then
    raise exception 'Lot introuvable.' using errcode = 'P0001';
  end if;
  v_new := v_batch.quantity_remaining + p_delta;
  if v_new < 0 then
    raise exception 'Stock insuffisant sur le lot % (disponible : %).', v_batch.batch_number, v_batch.quantity_remaining
      using errcode = 'P0003';
  end if;
  update public.product_batches
    set quantity_remaining = v_new,
        quantity_received = quantity_received + case when p_type in ('purchase_receipt', 'entry', 'opening', 'transfer_in') then greatest(p_delta, 0) else 0 end,
        status = case when v_new = 0 then 'depleted' when status = 'depleted' then 'active' else status end
    where id = p_batch_id;
  insert into public.stock_movements (pharmacy_id, branch_id, product_id, batch_id, movement_type, quantity, balance_after,
                                      unit_cost, reference_type, reference_id, reason, created_by)
  values (v_batch.pharmacy_id, v_batch.branch_id, v_batch.product_id, v_batch.id, p_type, p_delta, v_new,
          v_batch.unit_cost, p_reference_type, p_reference_id, p_reason, auth.uid());
  return v_new;
end;
$$;

-- Trouve ou crée un lot. Le coût unitaire devient la moyenne pondérée.
create or replace function private.upsert_batch(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_product_id uuid,
  p_batch_number text,
  p_expires_on date,
  p_manufactured_on date,
  p_quantity integer,
  p_unit_cost numeric,
  p_supplier_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_batch_number text := upper(trim(p_batch_number));
begin
  if char_length(coalesce(v_batch_number, '')) = 0 then
    raise exception 'Le numéro de lot est obligatoire.' using errcode = 'P0001';
  end if;
  if p_expires_on is null then
    raise exception 'La date d''expiration est obligatoire.' using errcode = 'P0001';
  end if;
  if p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'Coût unitaire invalide.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.products where id = p_product_id and pharmacy_id = p_pharmacy_id) then
    raise exception 'Produit introuvable.' using errcode = 'P0001';
  end if;

  select id into v_id from public.product_batches
    where branch_id = p_branch_id and product_id = p_product_id and batch_number = v_batch_number and expires_on = p_expires_on
    for update;
  if v_id is null then
    insert into public.product_batches (pharmacy_id, branch_id, product_id, batch_number, manufactured_on, expires_on,
                                        quantity_received, quantity_remaining, unit_cost, supplier_id, status)
    values (p_pharmacy_id, p_branch_id, p_product_id, v_batch_number, p_manufactured_on, p_expires_on, 0, 0,
            round(p_unit_cost, 4), p_supplier_id, 'active')
    returning id into v_id;
  else
    update public.product_batches
      set unit_cost = case
            when quantity_remaining + p_quantity > 0
              then round((quantity_remaining * unit_cost + p_quantity * p_unit_cost) / (quantity_remaining + p_quantity), 4)
            else unit_cost end,
          supplier_id = coalesce(p_supplier_id, supplier_id)
      where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function private.notify(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_type text,
  p_severity text,
  p_title text,
  p_body text,
  p_data jsonb default '{}'::jsonb,
  p_dedupe_key text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (pharmacy_id, branch_id, type, severity, title, body, data, dedupe_key)
  values (p_pharmacy_id, p_branch_id, p_type, p_severity, p_title, p_body, coalesce(p_data, '{}'::jsonb), p_dedupe_key)
  on conflict (pharmacy_id, dedupe_key) where dedupe_key is not null do nothing;
$$;

------------------------------------------------------------------------------
-- Entrées et ajustements manuels
------------------------------------------------------------------------------

create or replace function public.stock_receive(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_product_id uuid,
  p_batch_number text,
  p_expires_on date,
  p_quantity integer,
  p_unit_cost numeric,
  p_supplier_id uuid default null,
  p_manufactured_on date default null,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'stock.receive');
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La quantité doit être positive.' using errcode = 'P0001';
  end if;
  if p_expires_on <= private.local_today(p_pharmacy_id) then
    raise exception 'Impossible d''entrer en stock un lot déjà périmé.' using errcode = 'P0001';
  end if;
  if p_supplier_id is not null and not exists (select 1 from public.suppliers where id = p_supplier_id and pharmacy_id = p_pharmacy_id) then
    raise exception 'Fournisseur introuvable.' using errcode = 'P0001';
  end if;
  v_batch := private.upsert_batch(p_pharmacy_id, p_branch_id, p_product_id, p_batch_number, p_expires_on,
                                  p_manufactured_on, p_quantity, p_unit_cost, p_supplier_id);
  perform private.apply_stock_movement(v_batch, p_quantity, 'entry', 'manual_entry', null,
                                       coalesce(nullif(trim(p_reason), ''), 'Entrée de stock'));
  return v_batch;
end;
$$;

-- Sortie, perte, péremption, retour fournisseur ou correction (delta signé)
create or replace function public.stock_adjust(
  p_batch_id uuid,
  p_delta integer,
  p_type text,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.product_batches;
  v_permission text;
begin
  select * into v_batch from public.product_batches where id = p_batch_id;
  if v_batch.id is null then
    raise exception 'Lot introuvable.' using errcode = 'P0001';
  end if;
  if p_type not in ('adjustment', 'loss', 'expiry', 'exit', 'supplier_return') then
    raise exception 'Type de mouvement invalide.' using errcode = 'P0001';
  end if;
  v_permission := case when p_type = 'expiry' then 'expiry.manage' else 'stock.adjust' end;
  perform private.assert_can_write(v_batch.pharmacy_id, v_permission);
  perform private.assert_branch_access(v_batch.pharmacy_id, v_batch.branch_id);
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez la raison du mouvement.' using errcode = 'P0001';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'La quantité doit être différente de zéro.' using errcode = 'P0001';
  end if;
  if p_type <> 'adjustment' and p_delta > 0 then
    raise exception 'Ce type de mouvement ne peut que diminuer le stock.' using errcode = 'P0001';
  end if;
  return private.apply_stock_movement(p_batch_id, p_delta, p_type, 'manual_adjustment', null, trim(p_reason));
end;
$$;

------------------------------------------------------------------------------
-- Bons de commande et réceptions
------------------------------------------------------------------------------

create or replace function public.create_purchase_order(
  p_pharmacy_id uuid,
  p_branch_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_expected_date date default null,
  p_notes text default null,
  p_submit boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po uuid;
  v_item jsonb;
  v_total numeric := 0;
  v_qty integer;
  v_cost numeric;
  v_currency char(3);
begin
  perform private.assert_can_write(p_pharmacy_id, 'purchases.manage');
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  if not exists (select 1 from public.suppliers where id = p_supplier_id and pharmacy_id = p_pharmacy_id and status = 'active') then
    raise exception 'Fournisseur introuvable.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Ajoutez au moins un produit.' using errcode = 'P0001';
  end if;
  select base_currency into v_currency from public.pharmacies where id = p_pharmacy_id;

  insert into public.purchase_orders (pharmacy_id, branch_id, supplier_id, number, status, expected_date, currency, notes, created_by)
  values (p_pharmacy_id, p_branch_id, p_supplier_id, private.next_document_number(p_pharmacy_id, 'purchase_order', 'BC'),
          case when p_submit then 'ordered' else 'draft' end, p_expected_date, v_currency, nullif(trim(p_notes), ''), auth.uid())
  returning id into v_po;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    v_cost := (v_item ->> 'unit_cost')::numeric;
    if v_qty is null or v_qty <= 0 or v_cost is null or v_cost < 0 then
      raise exception 'Quantité ou coût invalide.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid and pharmacy_id = p_pharmacy_id) then
      raise exception 'Produit introuvable.' using errcode = 'P0001';
    end if;
    insert into public.purchase_items (pharmacy_id, purchase_order_id, product_id, quantity_ordered, unit_cost)
    values (p_pharmacy_id, v_po, (v_item ->> 'product_id')::uuid, v_qty, round(v_cost, 4));
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  update public.purchase_orders set total_amount = v_total where id = v_po;
  return v_po;
end;
$$;

create or replace function public.set_purchase_order_status(p_purchase_order_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po public.purchase_orders;
begin
  select * into v_po from public.purchase_orders where id = p_purchase_order_id for update;
  if v_po.id is null then
    raise exception 'Commande introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_po.pharmacy_id, 'purchases.manage');
  perform private.assert_branch_access(v_po.pharmacy_id, v_po.branch_id);
  if p_status = 'ordered' and v_po.status = 'draft' then
    update public.purchase_orders set status = 'ordered' where id = v_po.id;
  elsif p_status = 'cancelled' and v_po.status in ('draft', 'ordered') then
    update public.purchase_orders set status = 'cancelled' where id = v_po.id;
  else
    raise exception 'Changement de statut impossible.' using errcode = 'P0001';
  end if;
end;
$$;

-- Réception (totale ou partielle) : crée les lots et augmente le stock
create or replace function public.receive_purchase(
  p_purchase_order_id uuid,
  p_lines jsonb,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po public.purchase_orders;
  v_receipt uuid;
  v_line jsonb;
  v_item public.purchase_items;
  v_qty integer;
  v_cost numeric;
  v_expires date;
  v_batch uuid;
  v_remaining integer;
begin
  select * into v_po from public.purchase_orders where id = p_purchase_order_id for update;
  if v_po.id is null then
    raise exception 'Commande introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_po.pharmacy_id, 'stock.receive');
  perform private.assert_branch_access(v_po.pharmacy_id, v_po.branch_id);
  if v_po.status not in ('ordered', 'partially_received') then
    raise exception 'Cette commande ne peut pas être réceptionnée (statut : %).', v_po.status using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Aucune ligne à réceptionner.' using errcode = 'P0001';
  end if;

  insert into public.purchase_receipts (pharmacy_id, purchase_order_id, number, received_by, notes)
  values (v_po.pharmacy_id, v_po.id, private.next_document_number(v_po.pharmacy_id, 'purchase_receipt', 'REC'),
          auth.uid(), nullif(trim(p_notes), ''))
  returning id into v_receipt;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'quantity')::integer;
    if v_qty is null or v_qty = 0 then
      continue;
    end if;
    if v_qty < 0 then
      raise exception 'Quantité reçue invalide.' using errcode = 'P0001';
    end if;
    select * into v_item from public.purchase_items
      where id = (v_line ->> 'purchase_item_id')::uuid and purchase_order_id = v_po.id for update;
    if v_item.id is null then
      raise exception 'Ligne de commande introuvable.' using errcode = 'P0001';
    end if;
    v_remaining := v_item.quantity_ordered - v_item.quantity_received;
    if v_qty > v_remaining then
      raise exception 'Quantité reçue supérieure au reste à recevoir (%).', v_remaining using errcode = 'P0001';
    end if;
    v_expires := (v_line ->> 'expires_on')::date;
    if v_expires is null or v_expires <= private.local_today(v_po.pharmacy_id) then
      raise exception 'Date d''expiration absente ou dépassée pour un lot reçu.' using errcode = 'P0001';
    end if;
    v_cost := coalesce((v_line ->> 'unit_cost')::numeric, v_item.unit_cost);

    v_batch := private.upsert_batch(v_po.pharmacy_id, v_po.branch_id, v_item.product_id, v_line ->> 'batch_number',
                                    v_expires, (v_line ->> 'manufactured_on')::date, v_qty, v_cost, v_po.supplier_id);
    perform private.apply_stock_movement(v_batch, v_qty, 'purchase_receipt', 'purchase_receipt', v_receipt,
                                         'Réception ' || v_po.number);
    insert into public.purchase_receipt_items (pharmacy_id, receipt_id, purchase_item_id, batch_id, quantity, unit_cost)
    values (v_po.pharmacy_id, v_receipt, v_item.id, v_batch, v_qty, round(v_cost, 4));
    update public.purchase_items set quantity_received = quantity_received + v_qty where id = v_item.id;

    insert into public.product_costs (product_id, pharmacy_id, purchase_price)
    values (v_item.product_id, v_po.pharmacy_id, round(v_cost, 4))
    on conflict (product_id) do update set purchase_price = excluded.purchase_price;
  end loop;

  if not exists (select 1 from public.purchase_receipt_items where receipt_id = v_receipt) then
    raise exception 'Aucune quantité reçue.' using errcode = 'P0001';
  end if;

  update public.purchase_orders
    set status = case when exists (
          select 1 from public.purchase_items where purchase_order_id = v_po.id and quantity_received < quantity_ordered
        ) then 'partially_received' else 'received' end
    where id = v_po.id;

  perform private.notify(v_po.pharmacy_id, v_po.branch_id, 'goods_received', 'success',
    'Marchandises reçues', 'Réception enregistrée pour la commande ' || v_po.number || '.',
    jsonb_build_object('purchase_order_id', v_po.id));
  return v_receipt;
end;
$$;

create or replace function public.record_supplier_invoice(
  p_pharmacy_id uuid,
  p_supplier_id uuid,
  p_invoice_number text,
  p_invoice_date date,
  p_amount numeric,
  p_due_date date default null,
  p_purchase_order_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'purchases.manage');
  if p_amount is null or p_amount < 0 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;
  insert into public.supplier_invoices (pharmacy_id, supplier_id, purchase_order_id, invoice_number, invoice_date, due_date,
                                        currency, amount, created_by)
  values (p_pharmacy_id, p_supplier_id, p_purchase_order_id, trim(p_invoice_number), p_invoice_date, p_due_date,
          (select base_currency from public.pharmacies where id = p_pharmacy_id), round(p_amount, 2), auth.uid())
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'Cette facture existe déjà pour ce fournisseur.' using errcode = 'P0001';
  when foreign_key_violation then
    raise exception 'Fournisseur ou commande introuvable.' using errcode = 'P0001';
end;
$$;

create or replace function public.record_supplier_payment(
  p_pharmacy_id uuid,
  p_supplier_id uuid,
  p_amount numeric,
  p_method text,
  p_invoice_id uuid default null,
  p_reference text default null,
  p_paid_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_invoice public.supplier_invoices;
  v_paid numeric;
begin
  perform private.assert_can_write(p_pharmacy_id, 'supplier_payments.manage');
  if p_amount is null or p_amount <= 0 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;
  if p_invoice_id is not null then
    select * into v_invoice from public.supplier_invoices
      where id = p_invoice_id and pharmacy_id = p_pharmacy_id and supplier_id = p_supplier_id for update;
    if v_invoice.id is null then
      raise exception 'Facture introuvable.' using errcode = 'P0001';
    end if;
    select coalesce(sum(amount), 0) into v_paid from public.supplier_payments where invoice_id = v_invoice.id;
    if v_paid + p_amount > v_invoice.amount then
      raise exception 'Le paiement dépasse le reste dû sur la facture (%).', v_invoice.amount - v_paid using errcode = 'P0001';
    end if;
  end if;
  insert into public.supplier_payments (pharmacy_id, supplier_id, invoice_id, amount, currency, method, reference, paid_at, created_by)
  values (p_pharmacy_id, p_supplier_id, p_invoice_id, round(p_amount, 2),
          (select base_currency from public.pharmacies where id = p_pharmacy_id), trim(p_method), nullif(trim(p_reference), ''),
          coalesce(p_paid_at, now()), auth.uid())
  returning id into v_id;
  if v_invoice.id is not null then
    update public.supplier_invoices
      set status = case when v_paid + p_amount >= amount then 'paid' else 'partially_paid' end
      where id = v_invoice.id;
  end if;
  return v_id;
exception
  when foreign_key_violation then
    raise exception 'Fournisseur introuvable.' using errcode = 'P0001';
end;
$$;

-- Dettes : factures (ou, à défaut, réceptions valorisées) moins paiements
create or replace function public.supplier_balances(p_pharmacy_id uuid)
returns table (supplier_id uuid, supplier_name text, invoiced numeric, received_value numeric, paid numeric, balance numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission(p_pharmacy_id, 'purchases.view') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  return query
  select s.id, s.name,
         coalesce(inv.total, 0),
         coalesce(rec.total, 0),
         coalesce(pay.total, 0),
         greatest(coalesce(inv.total, 0), 0) - coalesce(pay.total, 0)
  from public.suppliers s
  left join lateral (
    select sum(i.amount) total from public.supplier_invoices i where i.supplier_id = s.id and i.status <> 'cancelled'
  ) inv on true
  left join lateral (
    select sum(ri.quantity * ri.unit_cost) total
    from public.purchase_receipt_items ri
    join public.purchase_receipts r on r.id = ri.receipt_id
    join public.purchase_orders po on po.id = r.purchase_order_id
    where po.supplier_id = s.id
  ) rec on true
  left join lateral (
    select sum(p.amount) total from public.supplier_payments p where p.supplier_id = s.id
  ) pay on true
  where s.pharmacy_id = p_pharmacy_id
  order by 6 desc, s.name;
end;
$$;

------------------------------------------------------------------------------
-- Transferts entre succursales
------------------------------------------------------------------------------

create or replace function public.create_stock_transfer(
  p_pharmacy_id uuid,
  p_from_branch_id uuid,
  p_to_branch_id uuid,
  p_items jsonb,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transfer uuid;
  v_item jsonb;
  v_need integer;
  v_take integer;
  v_batch record;
  v_today date := private.local_today(p_pharmacy_id);
  v_product uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'stock.transfer');
  perform private.assert_branch_access(p_pharmacy_id, p_from_branch_id);
  if p_from_branch_id = p_to_branch_id then
    raise exception 'Choisissez deux succursales différentes.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.branches where id = p_to_branch_id and pharmacy_id = p_pharmacy_id and status = 'active') then
    raise exception 'Succursale de destination introuvable.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Ajoutez au moins un produit.' using errcode = 'P0001';
  end if;

  insert into public.stock_transfers (pharmacy_id, number, from_branch_id, to_branch_id, status, notes, created_by, sent_by, sent_at)
  values (p_pharmacy_id, private.next_document_number(p_pharmacy_id, 'transfer', 'TR'), p_from_branch_id, p_to_branch_id,
          'sent', nullif(trim(p_notes), ''), auth.uid(), auth.uid(), now())
  returning id into v_transfer;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product := (v_item ->> 'product_id')::uuid;
    v_need := (v_item ->> 'quantity')::integer;
    if v_need is null or v_need <= 0 then
      raise exception 'Quantité invalide.' using errcode = 'P0001';
    end if;
    for v_batch in
      select id, quantity_remaining from public.product_batches
      where branch_id = p_from_branch_id and product_id = v_product and quantity_remaining > 0
        and expires_on > v_today and status = 'active'
      order by expires_on, received_at
      for update
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_batch.quantity_remaining);
      perform private.apply_stock_movement(v_batch.id, -v_take, 'transfer_out', 'stock_transfer', v_transfer, 'Transfert sortant');
      insert into public.stock_transfer_items (pharmacy_id, transfer_id, product_id, source_batch_id, quantity)
      values (p_pharmacy_id, v_transfer, v_product, v_batch.id, v_take);
      v_need := v_need - v_take;
    end loop;
    if v_need > 0 then
      raise exception 'Stock disponible insuffisant pour %.', (select name from public.products where id = v_product)
        using errcode = 'P0003';
    end if;
  end loop;

  perform private.notify(p_pharmacy_id, p_to_branch_id, 'transfer_sent', 'info', 'Transfert de stock en route',
    'Un transfert attend votre réception.', jsonb_build_object('transfer_id', v_transfer));
  return v_transfer;
end;
$$;

create or replace function public.receive_stock_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.stock_transfers;
  v_item record;
  v_batch uuid;
begin
  select * into v_t from public.stock_transfers where id = p_transfer_id for update;
  if v_t.id is null then
    raise exception 'Transfert introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_t.pharmacy_id, 'stock.receive');
  perform private.assert_branch_access(v_t.pharmacy_id, v_t.to_branch_id);
  if v_t.status <> 'sent' then
    raise exception 'Ce transfert n''est pas en attente de réception.' using errcode = 'P0001';
  end if;
  for v_item in
    select ti.id, ti.quantity, b.product_id, b.batch_number, b.expires_on, b.manufactured_on, b.unit_cost, b.supplier_id
    from public.stock_transfer_items ti join public.product_batches b on b.id = ti.source_batch_id
    where ti.transfer_id = v_t.id
  loop
    v_batch := private.upsert_batch(v_t.pharmacy_id, v_t.to_branch_id, v_item.product_id, v_item.batch_number,
                                    v_item.expires_on, v_item.manufactured_on, v_item.quantity, v_item.unit_cost, v_item.supplier_id);
    perform private.apply_stock_movement(v_batch, v_item.quantity, 'transfer_in', 'stock_transfer', v_t.id, 'Transfert reçu');
    update public.stock_transfer_items set received_quantity = v_item.quantity where id = v_item.id;
  end loop;
  update public.stock_transfers set status = 'received', received_by = auth.uid(), received_at = now() where id = v_t.id;
end;
$$;

create or replace function public.cancel_stock_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.stock_transfers;
  v_item record;
begin
  select * into v_t from public.stock_transfers where id = p_transfer_id for update;
  if v_t.id is null then
    raise exception 'Transfert introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_t.pharmacy_id, 'stock.transfer');
  perform private.assert_branch_access(v_t.pharmacy_id, v_t.from_branch_id);
  if v_t.status <> 'sent' then
    raise exception 'Seul un transfert en route peut être annulé.' using errcode = 'P0001';
  end if;
  for v_item in select source_batch_id, quantity from public.stock_transfer_items where transfer_id = v_t.id loop
    perform private.apply_stock_movement(v_item.source_batch_id, v_item.quantity, 'transfer_in', 'stock_transfer', v_t.id,
                                         'Annulation du transfert');
  end loop;
  update public.stock_transfers set status = 'cancelled' where id = v_t.id;
end;
$$;

------------------------------------------------------------------------------
-- Inventaires physiques
------------------------------------------------------------------------------

create or replace function public.start_inventory(p_pharmacy_id uuid, p_branch_id uuid, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid;
begin
  perform private.assert_can_write(p_pharmacy_id, 'inventory.manage');
  perform private.assert_branch_access(p_pharmacy_id, p_branch_id);
  if exists (select 1 from public.inventory_sessions where branch_id = p_branch_id and status = 'open') then
    raise exception 'Un inventaire est déjà en cours dans cette succursale.' using errcode = 'P0001';
  end if;
  insert into public.inventory_sessions (pharmacy_id, branch_id, number, notes, started_by)
  values (p_pharmacy_id, p_branch_id, private.next_document_number(p_pharmacy_id, 'inventory', 'INV'),
          nullif(trim(p_notes), ''), auth.uid())
  returning id into v_session;
  insert into public.inventory_items (pharmacy_id, session_id, product_id, batch_id, expected_quantity)
  select p_pharmacy_id, v_session, b.product_id, b.id, b.quantity_remaining
  from public.product_batches b
  where b.branch_id = p_branch_id and b.quantity_remaining > 0;
  return v_session;
end;
$$;

create or replace function public.record_inventory_count(p_item_id uuid, p_counted integer, p_justification text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.inventory_items;
  v_session public.inventory_sessions;
begin
  select * into v_item from public.inventory_items where id = p_item_id;
  select * into v_session from public.inventory_sessions where id = v_item.session_id;
  if v_session.id is null then
    raise exception 'Ligne d''inventaire introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_session.pharmacy_id, 'inventory.manage');
  perform private.assert_branch_access(v_session.pharmacy_id, v_session.branch_id);
  if v_session.status <> 'open' then
    raise exception 'Cet inventaire est clôturé.' using errcode = 'P0001';
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'Quantité comptée invalide.' using errcode = 'P0001';
  end if;
  update public.inventory_items
    set counted_quantity = p_counted, justification = nullif(trim(p_justification), ''),
        counted_by = auth.uid(), counted_at = now()
    where id = p_item_id;
end;
$$;

-- Clôture : applique les écarts comptés comme ajustements tracés
create or replace function public.close_inventory(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_sessions;
  v_item record;
  v_count integer := 0;
begin
  select * into v_session from public.inventory_sessions where id = p_session_id for update;
  if v_session.id is null then
    raise exception 'Inventaire introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_session.pharmacy_id, 'inventory.validate');
  perform private.assert_branch_access(v_session.pharmacy_id, v_session.branch_id);
  if v_session.status <> 'open' then
    raise exception 'Cet inventaire est déjà clôturé.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.inventory_items where session_id = p_session_id and counted_quantity is null) then
    raise exception 'Tous les lots doivent être comptés avant la clôture.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.inventory_items
    where session_id = p_session_id and difference <> 0 and coalesce(char_length(trim(justification)), 0) < 3
  ) then
    raise exception 'Chaque écart doit être justifié avant la clôture.' using errcode = 'P0001';
  end if;
  for v_item in
    select batch_id, difference, justification from public.inventory_items
    where session_id = p_session_id and difference <> 0
  loop
    perform private.apply_stock_movement(v_item.batch_id, v_item.difference, 'adjustment', 'inventory', p_session_id,
                                         'Inventaire ' || v_session.number || ' : ' || v_item.justification);
    v_count := v_count + 1;
  end loop;
  update public.inventory_sessions set status = 'closed', closed_by = auth.uid(), closed_at = now() where id = p_session_id;
  return v_count;
end;
$$;

create or replace function public.cancel_inventory(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_sessions;
begin
  select * into v_session from public.inventory_sessions where id = p_session_id for update;
  if v_session.id is null then
    raise exception 'Inventaire introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_session.pharmacy_id, 'inventory.manage');
  if v_session.status <> 'open' then
    raise exception 'Cet inventaire est déjà clôturé.' using errcode = 'P0001';
  end if;
  update public.inventory_sessions set status = 'cancelled', closed_by = auth.uid(), closed_at = now() where id = p_session_id;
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
      'stock_receive', 'stock_adjust', 'create_purchase_order', 'set_purchase_order_status', 'receive_purchase',
      'record_supplier_invoice', 'record_supplier_payment', 'supplier_balances', 'create_stock_transfer',
      'receive_stock_transfer', 'cancel_stock_transfer', 'start_inventory', 'record_inventory_count',
      'close_inventory', 'cancel_inventory')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end;
$$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
