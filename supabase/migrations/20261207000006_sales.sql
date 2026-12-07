-- PharmaGest : caisse, ventes, paiements, retours, dépenses et taux de change
-- Une vente est créée uniquement par une fonction serveur transactionnelle qui
-- recalcule les prix, alloue les lots (FEFO) et écrit les mouvements de stock.

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9_]{2,30}$'),
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('cash', 'mobile_money', 'card', 'bank', 'customer_credit', 'other')),
  currency char(3),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, code)
);

-- Historique des taux : jamais modifié, chaque changement crée une ligne
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  from_currency char(3) not null,
  to_currency char(3) not null,
  rate numeric(18, 6) not null check (rate > 0),
  effective_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  check (from_currency <> to_currency)
);
create index exchange_rates_lookup_idx on public.exchange_rates (pharmacy_id, from_currency, to_currency, effective_at desc);
create trigger exchange_rates_immutable before update or delete on public.exchange_rates
  for each row execute function private.prevent_mutation();

create table public.cash_registers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  branch_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (branch_id, name),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict
);

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  branch_id uuid not null,
  register_id uuid not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_by uuid not null references auth.users (id) on delete restrict,
  opened_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete restrict,
  closed_at timestamptz,
  closing_notes text check (char_length(closing_notes) <= 1000),
  unique (id, pharmacy_id),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (register_id, pharmacy_id) references public.cash_registers (id, pharmacy_id) on delete restrict
);
create unique index cash_sessions_one_open_idx on public.cash_sessions (register_id) where status = 'open';
create index cash_sessions_lookup_idx on public.cash_sessions (pharmacy_id, branch_id, opened_at desc);

-- Fonds initial, montant attendu et montant compté, par devise
create table public.cash_session_balances (
  session_id uuid not null,
  pharmacy_id uuid not null,
  currency char(3) not null,
  opening_amount numeric(14, 2) not null default 0 check (opening_amount >= 0),
  expected_amount numeric(14, 2),
  counted_amount numeric(14, 2) check (counted_amount >= 0),
  difference numeric(14, 2) generated always as (counted_amount - expected_amount) stored,
  primary key (session_id, currency),
  foreign key (session_id, pharmacy_id) references public.cash_sessions (id, pharmacy_id) on delete cascade
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  branch_id uuid not null,
  cash_session_id uuid,
  number text not null,
  client_request_id uuid not null,
  customer_id uuid,
  status text not null default 'completed' check (status in ('completed', 'voided', 'partially_refunded', 'refunded')),
  currency char(3) not null,
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  discount_total numeric(14, 2) not null default 0 check (discount_total >= 0),
  total numeric(14, 2) not null check (total >= 0),
  amount_paid numeric(14, 2) not null default 0 check (amount_paid >= 0),
  change_given numeric(14, 2) not null default 0 check (change_given >= 0),
  sold_by uuid not null references auth.users (id) on delete restrict,
  sold_at timestamptz not null default now(),
  voided_by uuid references auth.users (id) on delete restrict,
  voided_at timestamptz,
  void_reason text check (char_length(void_reason) <= 500),
  notes text check (char_length(notes) <= 500),
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  unique (pharmacy_id, client_request_id),
  check (total = subtotal - discount_total),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (cash_session_id, pharmacy_id) references public.cash_sessions (id, pharmacy_id) on delete restrict,
  foreign key (customer_id, pharmacy_id) references public.customers (id, pharmacy_id) on delete restrict
);
create index sales_lookup_idx on public.sales (pharmacy_id, branch_id, sold_at desc);
create index sales_seller_idx on public.sales (sold_by, sold_at desc);
create index sales_session_idx on public.sales (cash_session_id);
create index sales_customer_idx on public.sales (customer_id);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_id uuid not null,
  product_id uuid not null,
  unit_id uuid,
  unit_name text not null,
  unit_factor integer not null check (unit_factor > 0),
  quantity integer not null check (quantity > 0),
  base_quantity integer not null check (base_quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  discount_amount numeric(14, 2) not null default 0 check (discount_amount >= 0),
  line_total numeric(14, 2) not null check (line_total >= 0),
  returned_base_quantity integer not null default 0 check (returned_base_quantity >= 0),
  unique (id, pharmacy_id),
  check (base_quantity = quantity * unit_factor),
  check (returned_base_quantity <= base_quantity),
  check (line_total = round(unit_price * quantity, 2) - discount_amount),
  foreign key (sale_id, pharmacy_id) references public.sales (id, pharmacy_id) on delete restrict,
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete restrict,
  foreign key (unit_id, pharmacy_id) references public.product_units (id, pharmacy_id) on delete restrict
);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_product_idx on public.sale_items (product_id);

-- Allocation des lots (FEFO) et coût des marchandises vendues
create table public.sale_item_batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_item_id uuid not null,
  batch_id uuid not null,
  base_quantity integer not null check (base_quantity > 0),
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  returned_base_quantity integer not null default 0 check (returned_base_quantity >= 0),
  check (returned_base_quantity <= base_quantity),
  foreign key (sale_item_id, pharmacy_id) references public.sale_items (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);
create index sale_item_batches_item_idx on public.sale_item_batches (sale_item_id);
create index sale_item_batches_batch_idx on public.sale_item_batches (batch_id);

-- Encaissements (direction in) et remboursements (direction out)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_id uuid not null,
  method_id uuid not null,
  direction text not null default 'in' check (direction in ('in', 'out')),
  currency char(3) not null,
  amount numeric(14, 2) not null check (amount > 0),
  exchange_rate numeric(18, 6) not null default 1 check (exchange_rate > 0),
  amount_in_sale_currency numeric(14, 2) not null check (amount_in_sale_currency > 0),
  reference text check (char_length(reference) <= 120),
  cash_session_id uuid,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (sale_id, pharmacy_id) references public.sales (id, pharmacy_id) on delete restrict,
  foreign key (method_id, pharmacy_id) references public.payment_methods (id, pharmacy_id) on delete restrict,
  foreign key (cash_session_id, pharmacy_id) references public.cash_sessions (id, pharmacy_id) on delete restrict
);
create index payments_sale_idx on public.payments (sale_id);
create index payments_session_idx on public.payments (cash_session_id);
create trigger payments_immutable before update or delete on public.payments
  for each row execute function private.prevent_mutation();

create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_id uuid not null,
  number text not null,
  client_request_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 500),
  total numeric(14, 2) not null check (total >= 0),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, number),
  unique (pharmacy_id, client_request_id),
  foreign key (sale_id, pharmacy_id) references public.sales (id, pharmacy_id) on delete restrict
);
create index sale_returns_sale_idx on public.sale_returns (sale_id);

create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  return_id uuid not null,
  sale_item_id uuid not null,
  batch_id uuid not null,
  base_quantity integer not null check (base_quantity > 0),
  amount numeric(14, 2) not null check (amount >= 0),
  restocked boolean not null default true,
  foreign key (return_id, pharmacy_id) references public.sale_returns (id, pharmacy_id) on delete restrict,
  foreign key (sale_item_id, pharmacy_id) references public.sale_items (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id) references public.product_batches (id, pharmacy_id) on delete restrict
);
create index sale_return_items_return_idx on public.sale_return_items (return_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  branch_id uuid not null,
  cash_session_id uuid,
  category text not null check (char_length(category) between 1 and 60),
  description text not null check (char_length(description) between 1 and 500),
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null,
  paid_at timestamptz not null default now(),
  status text not null default 'recorded' check (status in ('recorded', 'cancelled')),
  cancelled_reason text check (char_length(cancelled_reason) <= 500),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete restrict,
  foreign key (cash_session_id, pharmacy_id) references public.cash_sessions (id, pharmacy_id) on delete restrict
);
create index expenses_lookup_idx on public.expenses (pharmacy_id, branch_id, paid_at desc);
create index expenses_session_idx on public.expenses (cash_session_id);

create trigger sales_pharmacy_lock before update on public.sales
  for each row execute function private.forbid_pharmacy_change();
create trigger cash_sessions_pharmacy_lock before update on public.cash_sessions
  for each row execute function private.forbid_pharmacy_change();
create trigger expenses_pharmacy_lock before update on public.expenses
  for each row execute function private.forbid_pharmacy_change();
