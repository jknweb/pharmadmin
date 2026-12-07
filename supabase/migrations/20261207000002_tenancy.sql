-- PharmaGest : pharmacies, succursales, utilisateurs, rôles et appartenances

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  legal_name text check (char_length(legal_name) <= 160),
  tax_id text check (char_length(tax_id) <= 60),
  license_number text check (char_length(license_number) <= 60),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 160),
  address text check (char_length(address) <= 300),
  city text check (char_length(city) <= 80),
  country_code char(2) not null default 'CD',
  base_currency char(3) not null default 'USD',
  secondary_currency char(3) default 'CDF',
  timezone text not null default 'Africa/Kinshasa',
  settings jsonb not null default jsonb_build_object(
    'expiry_thresholds_days', jsonb_build_array(7, 15, 30, 60, 90),
    'max_discount_percent', 10,
    'allow_customer_credit', false,
    'receipt_footer', 'Merci de votre visite'
  ),
  status text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  suspended_reason text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger pharmacies_updated_at before update on public.pharmacies
  for each row execute function private.set_updated_at();

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  name text not null check (char_length(name) between 2 and 120),
  code text not null check (code ~ '^[A-Z0-9-]{1,12}$'),
  address text check (char_length(address) <= 300),
  city text check (char_length(city) <= 80),
  phone text check (char_length(phone) <= 30),
  is_main boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, code)
);
create unique index branches_one_main_idx on public.branches (pharmacy_id) where is_main;
create trigger branches_updated_at before update on public.branches
  for each row execute function private.set_updated_at();
create trigger branches_pharmacy_lock before update on public.branches
  for each row execute function private.forbid_pharmacy_change();

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  phone text check (char_length(phone) <= 30),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- Crée automatiquement le profil à l'inscription
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    nullif(left(new.raw_user_meta_data ->> 'full_name', 120), ''),
    nullif(left(new.raw_user_meta_data ->> 'phone', 30), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  label text not null
);

-- Rôles : système (pharmacy_id nul) ou propres à une pharmacie.
-- rank : plus la valeur est basse, plus le rôle est élevé (propriétaire = 0).
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid references public.pharmacies (id) on delete cascade,
  code text not null check (code ~ '^[a-z_]{2,40}$'),
  name text not null check (char_length(name) between 2 and 60),
  description text,
  is_system boolean not null default false,
  rank integer not null default 100 check (rank >= 0),
  created_at timestamptz not null default now(),
  unique nulls not distinct (pharmacy_id, code)
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  status text not null default 'active' check (status in ('invited', 'active', 'disabled')),
  all_branches boolean not null default true,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pharmacy_id, user_id),
  unique (id, pharmacy_id)
);
create index memberships_user_idx on public.memberships (user_id) include (pharmacy_id, role_id, status);
create index memberships_role_idx on public.memberships (role_id);
create trigger memberships_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();
create trigger memberships_pharmacy_lock before update on public.memberships
  for each row execute function private.forbid_pharmacy_change();

-- Un rôle personnalisé ne peut être attribué que dans sa propre pharmacie
create or replace function private.check_membership_role()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role_pharmacy uuid;
begin
  select r.pharmacy_id into v_role_pharmacy from public.roles r where r.id = new.role_id;
  if v_role_pharmacy is not null and v_role_pharmacy <> new.pharmacy_id then
    raise exception 'Ce rôle n''appartient pas à cette pharmacie' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger memberships_role_scope before insert or update of role_id, pharmacy_id on public.memberships
  for each row execute function private.check_membership_role();

create table public.membership_branches (
  membership_id uuid not null,
  branch_id uuid not null,
  pharmacy_id uuid not null,
  primary key (membership_id, branch_id),
  foreign key (membership_id, pharmacy_id) references public.memberships (id, pharmacy_id) on delete cascade,
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete cascade
);
create index membership_branches_branch_idx on public.membership_branches (branch_id);

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Accès d'assistance : autorisé par la pharmacie, limité dans le temps, en lecture seule
create table public.support_access_grants (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  admin_user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 10 and 500),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '72 hours')
);
create index support_access_grants_lookup_idx on public.support_access_grants (admin_user_id, pharmacy_id);

-- Numérotation des documents (ventes, bons de commande, transferts...)
create table public.document_sequences (
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  doc_type text not null,
  period text not null,
  last_value bigint not null default 0,
  primary key (pharmacy_id, doc_type, period)
);

create or replace function private.next_document_number(p_pharmacy_id uuid, p_doc_type text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period text := to_char(now() at time zone 'Africa/Kinshasa', 'YYYY');
  v_value bigint;
begin
  insert into public.document_sequences as s (pharmacy_id, doc_type, period, last_value)
  values (p_pharmacy_id, p_doc_type, v_period, 1)
  on conflict (pharmacy_id, doc_type, period)
    do update set last_value = s.last_value + 1
  returning s.last_value into v_value;
  return p_prefix || '-' || v_period || '-' || lpad(v_value::text, 6, '0');
end;
$$;
