-- PharmaGest : abonnements, notifications, journal d'audit, paramètres globaux

create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,30}$'),
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) <= 500),
  currency char(3) not null default 'USD',
  price_monthly numeric(10, 2) not null check (price_monthly >= 0),
  price_yearly numeric(10, 2) not null check (price_yearly >= 0),
  max_branches integer check (max_branches > 0),
  max_users integer check (max_users > 0),
  max_products integer check (max_products > 0),
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null unique references public.pharmacies (id) on delete cascade,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  status text not null check (status in ('trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_status_idx on public.subscriptions (status, current_period_end);
create index subscriptions_plan_idx on public.subscriptions (plan_id);

-- Paiements d'abonnement : écrits uniquement par le serveur après confirmation du prestataire
create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  subscription_id uuid not null references public.subscriptions (id) on delete restrict,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly')),
  amount numeric(10, 2) not null check (amount > 0),
  currency char(3) not null,
  provider text not null check (char_length(provider) between 2 and 40),
  provider_reference text,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference)
);
create index subscription_payments_pharmacy_idx on public.subscription_payments (pharmacy_id, created_at desc);
create index subscription_payments_subscription_idx on public.subscription_payments (subscription_id);
create index subscription_payments_plan_idx on public.subscription_payments (plan_id);

-- pharmacy_id nul : annonce de la plateforme. user_id nul : visible par l'équipe de la pharmacie.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid references public.pharmacies (id) on delete cascade,
  branch_id uuid,
  user_id uuid references auth.users (id) on delete cascade,
  type text not null check (char_length(type) between 2 and 60),
  severity text not null default 'info' check (severity in ('info', 'success', 'warning', 'critical')),
  title text not null check (char_length(title) between 1 and 160),
  body text check (char_length(body) <= 2000),
  data jsonb not null default '{}'::jsonb,
  dedupe_key text,
  created_at timestamptz not null default now(),
  foreign key (branch_id, pharmacy_id) references public.branches (id, pharmacy_id) on delete cascade,
  check (pharmacy_id is not null or user_id is null)
);
create index notifications_pharmacy_idx on public.notifications (pharmacy_id, created_at desc);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_branch_idx on public.notifications (branch_id);
create unique index notifications_dedupe_idx on public.notifications (pharmacy_id, dedupe_key) where dedupe_key is not null;

create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
create index notification_reads_user_idx on public.notification_reads (user_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  pharmacy_id uuid references public.pharmacies (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_pharmacy_idx on public.audit_logs (pharmacy_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.prevent_mutation();

create table public.platform_settings (
  key text primary key check (key ~ '^[a-z0-9_.]{2,60}$'),
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger subscription_plans_updated_at before update on public.subscription_plans
  for each row execute function private.set_updated_at();
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();
create trigger subscription_payments_updated_at before update on public.subscription_payments
  for each row execute function private.set_updated_at();
create trigger platform_settings_updated_at before update on public.platform_settings
  for each row execute function private.set_updated_at();

-- Journal d'audit générique (qui, quoi, avant/après)
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_row jsonb := coalesce(v_new, v_old);
  v_pharmacy uuid;
begin
  v_pharmacy := case
    when tg_table_name = 'pharmacies' then (v_row ->> 'id')::uuid
    else (v_row ->> 'pharmacy_id')::uuid
  end;
  -- Lors d'une suppression en cascade, la pharmacie peut déjà avoir disparu
  if v_pharmacy is not null and not exists (select 1 from public.pharmacies p where p.id = v_pharmacy) then
    v_pharmacy := null;
  end if;
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, entity_id, data)
  values (
    v_pharmacy,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'product_id'),
    jsonb_strip_nulls(jsonb_build_object('old', v_old, 'new', v_new))
  );
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'pharmacies', 'branches', 'memberships', 'roles', 'products', 'product_costs', 'product_units',
    'suppliers', 'customers', 'payment_methods', 'exchange_rates', 'cash_registers',
    'subscriptions', 'subscription_plans', 'support_access_grants'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row_change()',
      t || '_audit', t
    );
  end loop;
end;
$$;
