-- PharmaGest : lots, mouvements de stock, transferts et inventaires
-- Les quantités de ces tables ne sont modifiées que par des fonctions transactionnelles
-- côté serveur. Le navigateur n'a qu'un accès en lecture.

create table public.product_batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  batch_number text not null check (char_length(batch_number) between 1 and 60),
  manufactured_on date,
  expires_on date not null,
  quantity_received integer not null default 0 check (quantity_received >= 0),
  quantity_remaining integer not null default 0 check (quantity_remaining >= 0),
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0),
  supplier_id uuid,
  status text not null default 'active' check (status in ('active', 'quarantined', 'depleted')),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (branch_id, product_id, batch_number, expires_on),
  check (manufactured_on is null or manufactured_on <= expires_on),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict,
  foreign key (supplier_id, pharmacy_id) references public.suppliers (id, pharmacy_id) on delete restrict
);
-- Index FEFO : lots disponibles triés par date d'expiration
create index product_batches_fefo_idx on public.product_batches (pharmacy_id, branch_id, product_id, expires_on)
  where quantity_remaining > 0;
create index product_batches_expiry_idx on public.product_batches (pharmacy_id, expires_on)
  where quantity_remaining > 0;
create index product_batches_product_idx on public.product_batches (product_id);
create index product_batches_supplier_idx on public.product_batches (supplier_id);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  pharmacy_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  batch_id uuid not null,
  movement_type text not null check (movement_type in (
    'opening', 'purchase_receipt', 'sale', 'sale_return', 'sale_void',
    'transfer_out', 'transfer_in', 'adjustment', 'loss', 'expiry', 'supplier_return'
  )),
  quantity integer not null check (quantity <> 0),
  balance_after integer not null check (balance_after >= 0),
  unit_cost numeric(14, 4) not null default 0,
  reference_type text,
  reference_id uuid,
  reason text check (char_length(reason) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);
create index stock_movements_lookup_idx on public.stock_movements (pharmacy_id, branch_id, created_at desc);
create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_batch_idx on public.stock_movements (batch_id);
create index stock_movements_reference_idx on public.stock_movements (reference_type, reference_id);
create trigger stock_movements_immutable before update or delete on public.stock_movements
  for each row execute function private.prevent_mutation();

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  number text not null,
  from_branch_id uuid not null,
  to_branch_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'received', 'cancelled')),
  notes text check (char_length(notes) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  sent_by uuid references auth.users (id) on delete set null,
  sent_at timestamptz,
  received_by uuid references auth.users (id) on delete set null,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  check (from_branch_id <> to_branch_id),
  foreign key (from_branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (to_branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict
);
create index stock_transfers_from_idx on public.stock_transfers (from_branch_id, created_at desc);
create index stock_transfers_to_idx on public.stock_transfers (to_branch_id, created_at desc);

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  transfer_id uuid not null,
  product_id uuid not null,
  source_batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  received_quantity integer check (received_quantity >= 0 and received_quantity <= quantity),
  foreign key (transfer_id, pharmacy_id) references public.stock_transfers (id, pharmacy_id) on delete cascade,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict,
  foreign key (source_batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);
create index stock_transfer_items_transfer_idx on public.stock_transfer_items (transfer_id);

create table public.inventory_sessions (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  branch_id uuid not null,
  number text not null,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  notes text check (char_length(notes) <= 1000),
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict
);
create unique index inventory_sessions_one_open_idx on public.inventory_sessions (branch_id) where status = 'open';

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  session_id uuid not null,
  product_id uuid not null,
  batch_id uuid not null,
  expected_quantity integer not null check (expected_quantity >= 0),
  counted_quantity integer check (counted_quantity >= 0),
  difference integer generated always as (counted_quantity - expected_quantity) stored,
  justification text check (char_length(justification) <= 500),
  counted_by uuid references auth.users (id) on delete set null,
  counted_at timestamptz,
  unique (session_id, batch_id),
  foreign key (session_id, pharmacy_id) references public.inventory_sessions (id, pharmacy_id) on delete cascade,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);

create trigger product_batches_updated_at before update on public.product_batches
  for each row execute function private.set_updated_at();
create trigger product_batches_pharmacy_lock before update on public.product_batches
  for each row execute function private.forbid_pharmacy_change();
create trigger stock_transfers_updated_at before update on public.stock_transfers
  for each row execute function private.set_updated_at();
create trigger stock_transfers_pharmacy_lock before update on public.stock_transfers
  for each row execute function private.forbid_pharmacy_change();
