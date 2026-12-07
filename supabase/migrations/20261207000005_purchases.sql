-- PharmaGest : bons de commande, réceptions, factures et paiements fournisseurs

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  branch_id uuid not null,
  supplier_id uuid not null,
  number text not null,
  status text not null default 'draft' check (status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  order_date date not null default current_date,
  expected_date date,
  currency char(3) not null default 'USD',
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  notes text check (char_length(notes) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (supplier_id, pharmacy_id) references public.suppliers (id, pharmacy_id) on delete restrict
);
create index purchase_orders_lookup_idx on public.purchase_orders (pharmacy_id, branch_id, order_date desc);
create index purchase_orders_supplier_idx on public.purchase_orders (supplier_id, order_date desc);

-- Quantités en unité de base
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  purchase_order_id uuid not null,
  product_id uuid not null,
  quantity_ordered integer not null check (quantity_ordered > 0),
  quantity_received integer not null default 0 check (quantity_received >= 0),
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  unique (id, pharmacy_id),
  check (quantity_received <= quantity_ordered),
  foreign key (purchase_order_id, pharmacy_id) references public.purchase_orders (id, pharmacy_id) on delete cascade,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict
);
create index purchase_items_order_idx on public.purchase_items (purchase_order_id);
create index purchase_items_product_idx on public.purchase_items (product_id);

-- Chaque réception (totale ou partielle) est un document distinct
create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  purchase_order_id uuid not null,
  number text not null,
  received_by uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now(),
  notes text check (char_length(notes) <= 1000),
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  foreign key (purchase_order_id, pharmacy_id) references public.purchase_orders (id, pharmacy_id) on delete restrict
);

create table public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  receipt_id uuid not null,
  purchase_item_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  foreign key (receipt_id, pharmacy_id) references public.purchase_receipts (id, pharmacy_id) on delete restrict,
  foreign key (purchase_item_id, pharmacy_id) references public.purchase_items (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);
create index purchase_receipt_items_receipt_idx on public.purchase_receipt_items (receipt_id);

create table public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  supplier_id uuid not null,
  purchase_order_id uuid,
  invoice_number text not null check (char_length(invoice_number) between 1 and 60),
  invoice_date date not null,
  due_date date,
  currency char(3) not null default 'USD',
  amount numeric(14, 2) not null check (amount >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partially_paid', 'paid', 'cancelled')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, supplier_id, invoice_number),
  foreign key (supplier_id, pharmacy_id) references public.suppliers (id, pharmacy_id) on delete restrict,
  foreign key (purchase_order_id, pharmacy_id) references public.purchase_orders (id, pharmacy_id) on delete restrict
);
create index supplier_invoices_supplier_idx on public.supplier_invoices (supplier_id, invoice_date desc);

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  supplier_id uuid not null,
  invoice_id uuid,
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null default 'USD',
  method text not null check (char_length(method) between 1 and 40),
  reference text check (char_length(reference) <= 120),
  paid_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (supplier_id, pharmacy_id) references public.suppliers (id, pharmacy_id) on delete restrict,
  foreign key (invoice_id, pharmacy_id) references public.supplier_invoices (id, pharmacy_id) on delete restrict
);
create index supplier_payments_supplier_idx on public.supplier_payments (supplier_id, paid_at desc);
create index supplier_payments_invoice_idx on public.supplier_payments (invoice_id);

create trigger purchase_orders_updated_at before update on public.purchase_orders
  for each row execute function private.set_updated_at();
create trigger purchase_orders_pharmacy_lock before update on public.purchase_orders
  for each row execute function private.forbid_pharmacy_change();
create trigger supplier_invoices_updated_at before update on public.supplier_invoices
  for each row execute function private.set_updated_at();
create trigger supplier_invoices_pharmacy_lock before update on public.supplier_invoices
  for each row execute function private.forbid_pharmacy_change();
create trigger supplier_payments_immutable before update or delete on public.supplier_payments
  for each row execute function private.prevent_mutation();
