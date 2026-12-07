-- PharmaGest : catalogue (catégories, fabricants, produits, unités, fournisseurs, clients)
-- Toutes les quantités sont stockées en unité de base (entier). Une unité de vente
-- (boîte, plaquette...) est convertie par un facteur entier, sans arrondi possible.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  parent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  foreign key (parent_id, pharmacy_id) references public.categories (id, pharmacy_id) on delete restrict
);
create unique index categories_name_idx on public.categories (pharmacy_id, lower(name));

create table public.manufacturers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  country text check (char_length(country) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);
create unique index manufacturers_name_idx on public.manufacturers (pharmacy_id, lower(name));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  generic_name text check (char_length(generic_name) <= 160),
  code text check (char_length(code) <= 40),
  barcode text check (char_length(barcode) <= 64),
  category_id uuid,
  manufacturer_id uuid,
  dosage text check (char_length(dosage) <= 60),
  dosage_form text check (char_length(dosage_form) <= 60),
  packaging text check (char_length(packaging) <= 120),
  base_unit text not null default 'unité' check (char_length(base_unit) between 1 and 30),
  sale_price numeric(14, 2) not null default 0 check (sale_price >= 0),
  min_stock integer not null default 0 check (min_stock >= 0),
  requires_prescription boolean not null default false,
  description text check (char_length(description) <= 2000),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  foreign key (category_id, pharmacy_id) references public.categories (id, pharmacy_id) on delete restrict,
  foreign key (manufacturer_id, pharmacy_id) references public.manufacturers (id, pharmacy_id) on delete restrict
);
create unique index products_code_idx on public.products (pharmacy_id, lower(code)) where code is not null;
create unique index products_barcode_idx on public.products (pharmacy_id, barcode) where barcode is not null;
create index products_pharmacy_status_idx on public.products (pharmacy_id, status, name);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create index products_generic_trgm_idx on public.products using gin (generic_name extensions.gin_trgm_ops);
create index products_category_idx on public.products (category_id);
create index products_manufacturer_idx on public.products (manufacturer_id);

-- Coût d'achat de référence, séparé pour être masqué aux rôles non autorisés
create table public.product_costs (
  product_id uuid primary key,
  pharmacy_id uuid not null,
  purchase_price numeric(14, 4) not null default 0 check (purchase_price >= 0),
  updated_at timestamptz not null default now(),
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete cascade
);

-- Conditionnements de vente : 1 boîte = factor unités de base
create table public.product_units (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  product_id uuid not null,
  name text not null check (char_length(name) between 1 and 40),
  factor integer not null check (factor > 0),
  barcode text check (char_length(barcode) <= 64),
  sale_price numeric(14, 2) check (sale_price >= 0),
  is_default_sale boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (product_id, name),
  foreign key (product_id, pharmacy_id) references public.products (id, pharmacy_id) on delete cascade
);
create unique index product_units_barcode_idx on public.product_units (pharmacy_id, barcode) where barcode is not null;
create unique index product_units_one_default_idx on public.product_units (product_id) where is_default_sale;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  contact_name text check (char_length(contact_name) <= 120),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 160),
  address text check (char_length(address) <= 300),
  tax_id text check (char_length(tax_id) <= 60),
  notes text check (char_length(notes) <= 2000),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);
create index suppliers_pharmacy_idx on public.suppliers (pharmacy_id, status, name);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 160),
  address text check (char_length(address) <= 300),
  credit_limit numeric(14, 2) not null default 0 check (credit_limit >= 0),
  notes text check (char_length(notes) <= 2000),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);
create index customers_pharmacy_idx on public.customers (pharmacy_id, status, name);
create index customers_phone_idx on public.customers (pharmacy_id, phone);

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'manufacturers', 'products', 'product_units', 'suppliers', 'customers'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.forbid_pharmacy_change()', t || '_pharmacy_lock', t);
  end loop;
end;
$$;
create trigger product_costs_updated_at before update on public.product_costs
  for each row execute function private.set_updated_at();
create trigger product_costs_pharmacy_lock before update on public.product_costs
  for each row execute function private.forbid_pharmacy_change();
