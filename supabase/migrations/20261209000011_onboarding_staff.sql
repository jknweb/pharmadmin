-- PharmaGest : inscription d'une pharmacie, invitations du personnel, limites des formules

------------------------------------------------------------------------------
-- Compléments de schéma
------------------------------------------------------------------------------

alter table public.profiles add column email text;

-- Le profil reprend l'email du compte (utile pour la gestion du personnel)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, email)
  values (
    new.id,
    nullif(left(new.raw_user_meta_data ->> 'full_name', 120), ''),
    nullif(left(new.raw_user_meta_data ->> 'phone', 30), ''),
    lower(new.email)
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create or replace function private.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function private.sync_user_email();

update public.profiles p set email = lower(u.email) from auth.users u where u.id = p.id;

-- Types de mouvements : entrée et sortie manuelles
alter table public.stock_movements drop constraint stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check check (movement_type in (
  'opening', 'entry', 'exit', 'purchase_receipt', 'sale', 'sale_return', 'sale_void',
  'transfer_out', 'transfer_in', 'adjustment', 'loss', 'expiry', 'supplier_return'
));

create or replace function private.can_access_branch(p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_branch_id in (select private.accessible_branch_ids());
$$;

create or replace function private.require_auth()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Vous devez être connecté.' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

-- Lève une erreur claire si l'utilisateur ne peut pas écrire avec cette permission
create or replace function private.assert_can_write(p_pharmacy_id uuid, p_permission text)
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
  if not private.is_pharmacy_writable(p_pharmacy_id) then
    raise exception 'Abonnement expiré ou pharmacie suspendue : les modifications sont bloquées.' using errcode = 'P0002';
  end if;
  if not private.can_write(p_pharmacy_id, p_permission) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.assert_branch_access(p_pharmacy_id uuid, p_branch_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.branches b where b.id = p_branch_id and b.pharmacy_id = p_pharmacy_id) then
    raise exception 'Succursale introuvable.' using errcode = 'P0001';
  end if;
  if not private.can_access_branch(p_branch_id) then
    raise exception 'Vous n''avez pas accès à cette succursale.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.reserved_slugs()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'admin', 'api', 'app', 'auth', 'login', 'connexion', 'inscription', 'invitation', 'compte',
    'aide', 'support', 'static', 'www', 'pharmagest', 'mot-de-passe', 'deconnexion', 'abonnement',
    'hors-ligne', 'offline', 'tarifs', 'contact', 'legal', 'cgu', 'confidentialite', 'nouvelle-pharmacie'
  ];
$$;

create or replace function public.is_slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_slug, '') ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
    and not (p_slug = any (private.reserved_slugs()))
    and not exists (select 1 from public.pharmacies p where p.slug = p_slug);
$$;

------------------------------------------------------------------------------
-- Limites des formules
------------------------------------------------------------------------------

create or replace function private.current_plan(p_pharmacy_id uuid)
returns public.subscription_plans
language sql
stable
security definer
set search_path = ''
as $$
  select sp.* from public.subscriptions s
  join public.subscription_plans sp on sp.id = s.plan_id
  where s.pharmacy_id = p_pharmacy_id;
$$;

create or replace function private.enforce_branch_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
  v_count integer;
begin
  select (private.current_plan(new.pharmacy_id)).max_branches into v_max;
  if v_max is not null then
    select count(*) into v_count from public.branches where pharmacy_id = new.pharmacy_id and status = 'active';
    if v_count >= v_max then
      raise exception 'Votre formule permet % succursale(s). Changez de formule pour en ajouter.', v_max using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger branches_plan_limit before insert on public.branches
  for each row execute function private.enforce_branch_limit();

create or replace function private.enforce_product_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
  v_count integer;
begin
  select (private.current_plan(new.pharmacy_id)).max_products into v_max;
  if v_max is not null then
    select count(*) into v_count from public.products where pharmacy_id = new.pharmacy_id and status = 'active';
    if v_count >= v_max then
      raise exception 'Votre formule permet % produits actifs.', v_max using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger products_plan_limit before insert on public.products
  for each row execute function private.enforce_product_limit();

-- Chaque nouvelle succursale reçoit une caisse
create or replace function private.create_default_register()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cash_registers (pharmacy_id, branch_id, name) values (new.pharmacy_id, new.id, 'Caisse 1');
  return new;
end;
$$;
create trigger branches_default_register after insert on public.branches
  for each row execute function private.create_default_register();

------------------------------------------------------------------------------
-- Création de l'espace pharmacie
------------------------------------------------------------------------------

create or replace function public.create_pharmacy_workspace(
  p_name text,
  p_slug text,
  p_phone text default null,
  p_city text default null,
  p_address text default null,
  p_license_number text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_slug text := lower(trim(p_slug));
  v_pharmacy uuid;
  v_branch uuid;
  v_owner_role uuid;
  v_plan uuid;
  v_trial_days integer;
begin
  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception 'Confirmez votre adresse email avant de créer une pharmacie.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.pharmacies where created_by = v_uid) >= 3 then
    raise exception 'Ce compte a atteint le nombre maximal de pharmacies (3).' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Le nom de la pharmacie est obligatoire.' using errcode = 'P0001';
  end if;
  if not public.is_slug_available(v_slug) then
    raise exception 'L''identifiant « % » n''est pas disponible.', v_slug using errcode = 'P0001';
  end if;

  insert into public.pharmacies (name, slug, phone, city, address, license_number, created_by)
  values (trim(p_name), v_slug, nullif(trim(p_phone), ''), nullif(trim(p_city), ''), nullif(trim(p_address), ''),
          nullif(trim(p_license_number), ''), v_uid)
  returning id into v_pharmacy;

  select coalesce((value #>> '{}')::integer, 14) into v_trial_days from public.platform_settings where key = 'trial.days';
  select id into v_plan from public.subscription_plans
    where code = coalesce((select value #>> '{}' from public.platform_settings where key = 'trial.plan'), 'pro');
  if v_plan is null then
    select id into v_plan from public.subscription_plans where is_active order by sort_order limit 1;
  end if;
  insert into public.subscriptions (pharmacy_id, plan_id, status, trial_ends_at, current_period_start)
  values (v_pharmacy, v_plan, 'trialing', now() + make_interval(days => coalesce(v_trial_days, 14)), now());

  insert into public.branches (pharmacy_id, name, code, city, address, phone, is_main)
  values (v_pharmacy, 'Siège', 'SIEGE', nullif(trim(p_city), ''), nullif(trim(p_address), ''), nullif(trim(p_phone), ''), true)
  returning id into v_branch;

  select id into v_owner_role from public.roles where pharmacy_id is null and code = 'owner';
  insert into public.memberships (pharmacy_id, user_id, role_id) values (v_pharmacy, v_uid, v_owner_role);

  insert into public.payment_methods (pharmacy_id, code, name, kind, currency, is_active, sort_order) values
    (v_pharmacy, 'cash_usd', 'Espèces USD', 'cash', 'USD', true, 1),
    (v_pharmacy, 'cash_cdf', 'Espèces CDF', 'cash', 'CDF', true, 2),
    (v_pharmacy, 'mpesa', 'M-Pesa', 'mobile_money', null, true, 3),
    (v_pharmacy, 'airtel_money', 'Airtel Money', 'mobile_money', null, true, 4),
    (v_pharmacy, 'orange_money', 'Orange Money', 'mobile_money', null, true, 5),
    (v_pharmacy, 'card', 'Carte bancaire', 'card', null, false, 6),
    (v_pharmacy, 'customer_credit', 'Crédit client', 'customer_credit', null, false, 7);

  insert into public.notifications (pharmacy_id, type, severity, title, body)
  values (v_pharmacy, 'welcome', 'success', 'Bienvenue sur PharmaGest',
          'Votre essai gratuit a commencé. Ajoutez vos produits, puis enregistrez votre stock et le taux de change du jour.');

  return v_slug;
end;
$$;

------------------------------------------------------------------------------
-- Invitations du personnel
------------------------------------------------------------------------------

create table public.pharmacy_invitations (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id uuid not null references public.roles (id) on delete cascade,
  all_branches boolean not null default true,
  branch_ids uuid[] not null default '{}',
  token_hash text not null unique,
  invited_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index pharmacy_invitations_pharmacy_idx on public.pharmacy_invitations (pharmacy_id, created_at desc);
alter table public.pharmacy_invitations enable row level security;
create policy pharmacy_invitations_select on public.pharmacy_invitations for select to authenticated
  using (pharmacy_id in (select private.pharmacies_with_permission('staff.view')));
revoke all on public.pharmacy_invitations from anon, authenticated;
-- Le hachage du jeton n'est jamais lisible
grant select (id, pharmacy_id, email, role_id, all_branches, branch_ids, invited_by, expires_at, accepted_at,
  accepted_by, revoked_at, created_at) on public.pharmacy_invitations to authenticated;

create or replace function private.role_rank_of(p_pharmacy_id uuid, p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select r.rank from public.memberships m join public.roles r on r.id = m.role_id
  where m.pharmacy_id = p_pharmacy_id and m.user_id = p_user_id and m.status = 'active';
$$;

-- Vérifie qu'un utilisateur peut attribuer ce rôle (pas de rôle supérieur ou égal au sien, sauf propriétaire)
create or replace function private.assert_can_assign_role(p_pharmacy_id uuid, p_role_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_my_rank integer := private.role_rank_of(p_pharmacy_id, auth.uid());
  v_target_rank integer;
  v_role_pharmacy uuid;
begin
  select rank, pharmacy_id into v_target_rank, v_role_pharmacy from public.roles where id = p_role_id;
  if v_target_rank is null or (v_role_pharmacy is not null and v_role_pharmacy <> p_pharmacy_id) then
    raise exception 'Rôle introuvable.' using errcode = 'P0001';
  end if;
  if v_my_rank is null or (v_my_rank <> 0 and v_target_rank <= v_my_rank) then
    raise exception 'Vous ne pouvez pas attribuer un rôle égal ou supérieur au vôtre.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.invite_member(
  p_pharmacy_id uuid,
  p_email text,
  p_role_code text,
  p_all_branches boolean default true,
  p_branch_ids uuid[] default '{}'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_email text := lower(trim(p_email));
  v_role uuid;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_max integer;
  v_used integer;
begin
  perform private.assert_can_write(p_pharmacy_id, 'staff.manage');
  select id into v_role from public.roles
    where code = p_role_code and (pharmacy_id is null or pharmacy_id = p_pharmacy_id)
    order by pharmacy_id nulls last limit 1;
  if v_role is null then
    raise exception 'Rôle inconnu.' using errcode = 'P0001';
  end if;
  perform private.assert_can_assign_role(p_pharmacy_id, v_role);

  if not coalesce(p_all_branches, true) then
    if coalesce(array_length(p_branch_ids, 1), 0) = 0 then
      raise exception 'Choisissez au moins une succursale.' using errcode = 'P0001';
    end if;
    if exists (select 1 from unnest(p_branch_ids) b where not exists (
      select 1 from public.branches br where br.id = b and br.pharmacy_id = p_pharmacy_id)) then
      raise exception 'Succursale invalide.' using errcode = 'P0001';
    end if;
  end if;

  if exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.user_id
    where m.pharmacy_id = p_pharmacy_id and p.email = v_email and m.status = 'active'
  ) then
    raise exception 'Cette personne fait déjà partie de l''équipe.' using errcode = 'P0001';
  end if;

  select (private.current_plan(p_pharmacy_id)).max_users into v_max;
  if v_max is not null then
    select (select count(*) from public.memberships where pharmacy_id = p_pharmacy_id and status = 'active')
         + (select count(*) from public.pharmacy_invitations
            where pharmacy_id = p_pharmacy_id and accepted_at is null and revoked_at is null and expires_at > now())
      into v_used;
    if v_used >= v_max then
      raise exception 'Votre formule permet % utilisateurs.', v_max using errcode = 'P0001';
    end if;
  end if;

  update public.pharmacy_invitations set revoked_at = now()
    where pharmacy_id = p_pharmacy_id and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.pharmacy_invitations (pharmacy_id, email, role_id, all_branches, branch_ids, token_hash, invited_by, expires_at)
  values (p_pharmacy_id, v_email, v_role, coalesce(p_all_branches, true),
          case when coalesce(p_all_branches, true) then '{}' else p_branch_ids end,
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid, now() + interval '7 days');

  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, data)
  values (p_pharmacy_id, v_uid, 'invite', 'memberships', jsonb_build_object('email', v_email, 'role', p_role_code));

  return v_token;
end;
$$;

create or replace function public.get_invitation(p_token text)
returns table (pharmacy_name text, role_name text, email text, expired boolean, accepted boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select ph.name, r.name, i.email, i.expires_at < now() or i.revoked_at is not null, i.accepted_at is not null
  from public.pharmacy_invitations i
  join public.pharmacies ph on ph.id = i.pharmacy_id
  join public.roles r on r.id = i.role_id
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

create or replace function public.accept_invitation(p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_email text;
  v_inv public.pharmacy_invitations;
  v_membership uuid;
  v_slug text;
begin
  select lower(email) into v_email from auth.users where id = v_uid;
  select * into v_inv from public.pharmacy_invitations
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    for update;
  if v_inv.id is null or v_inv.revoked_at is not null then
    raise exception 'Invitation introuvable ou annulée.' using errcode = 'P0001';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'Cette invitation a déjà été utilisée.' using errcode = 'P0001';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'Cette invitation a expiré. Demandez-en une nouvelle.' using errcode = 'P0001';
  end if;
  if v_inv.email <> v_email then
    raise exception 'Cette invitation a été envoyée à une autre adresse email (%).', v_inv.email using errcode = '42501';
  end if;

  insert into public.memberships (pharmacy_id, user_id, role_id, status, all_branches, invited_by)
  values (v_inv.pharmacy_id, v_uid, v_inv.role_id, 'active', v_inv.all_branches, v_inv.invited_by)
  on conflict (pharmacy_id, user_id) do update
    set role_id = excluded.role_id, status = 'active', all_branches = excluded.all_branches
  returning id into v_membership;

  delete from public.membership_branches where membership_id = v_membership;
  if not v_inv.all_branches then
    insert into public.membership_branches (membership_id, branch_id, pharmacy_id)
    select v_membership, b, v_inv.pharmacy_id from unnest(v_inv.branch_ids) b;
  end if;

  update public.pharmacy_invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  select slug into v_slug from public.pharmacies where id = v_inv.pharmacy_id;
  return v_slug;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pharmacy uuid;
begin
  select pharmacy_id into v_pharmacy from public.pharmacy_invitations where id = p_invitation_id;
  if v_pharmacy is null then
    raise exception 'Invitation introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_pharmacy, 'staff.manage');
  update public.pharmacy_invitations set revoked_at = now() where id = p_invitation_id and accepted_at is null;
end;
$$;

-- Modifie le rôle, le statut ou les succursales d'un membre
create or replace function public.update_member(
  p_membership_id uuid,
  p_role_code text,
  p_status text,
  p_all_branches boolean,
  p_branch_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_m public.memberships;
  v_role uuid;
  v_my_rank integer;
  v_target_current_rank integer;
  v_owner_role uuid;
begin
  select * into v_m from public.memberships where id = p_membership_id for update;
  if v_m.id is null then
    raise exception 'Membre introuvable.' using errcode = 'P0001';
  end if;
  perform private.assert_can_write(v_m.pharmacy_id, 'staff.manage');
  if v_m.user_id = v_uid then
    raise exception 'Vous ne pouvez pas modifier votre propre accès.' using errcode = '42501';
  end if;
  if p_status not in ('active', 'disabled') then
    raise exception 'Statut invalide.' using errcode = 'P0001';
  end if;

  v_my_rank := private.role_rank_of(v_m.pharmacy_id, v_uid);
  select rank into v_target_current_rank from public.roles where id = v_m.role_id;
  if v_my_rank <> 0 and v_target_current_rank <= v_my_rank then
    raise exception 'Vous ne pouvez pas modifier un membre de rang égal ou supérieur.' using errcode = '42501';
  end if;

  select id into v_role from public.roles
    where code = p_role_code and (pharmacy_id is null or pharmacy_id = v_m.pharmacy_id)
    order by pharmacy_id nulls last limit 1;
  perform private.assert_can_assign_role(v_m.pharmacy_id, v_role);

  -- Toujours au moins un propriétaire actif
  select id into v_owner_role from public.roles where pharmacy_id is null and code = 'owner';
  if v_m.role_id = v_owner_role and (v_role <> v_owner_role or p_status <> 'active') and (
    select count(*) from public.memberships
    where pharmacy_id = v_m.pharmacy_id and role_id = v_owner_role and status = 'active' and id <> v_m.id
  ) = 0 then
    raise exception 'La pharmacie doit garder au moins un propriétaire actif.' using errcode = 'P0001';
  end if;

  update public.memberships
    set role_id = v_role, status = p_status, all_branches = coalesce(p_all_branches, true)
    where id = v_m.id;
  delete from public.membership_branches where membership_id = v_m.id;
  if not coalesce(p_all_branches, true) then
    if coalesce(array_length(p_branch_ids, 1), 0) = 0 then
      raise exception 'Choisissez au moins une succursale.' using errcode = 'P0001';
    end if;
    insert into public.membership_branches (membership_id, branch_id, pharmacy_id)
    select v_m.id, b.id, v_m.pharmacy_id from public.branches b
    where b.pharmacy_id = v_m.pharmacy_id and b.id = any (p_branch_ids);
  end if;
end;
$$;

-- Trace les connexions dans le journal de chaque pharmacie de l'utilisateur
create or replace function public.log_sign_in()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
begin
  insert into public.audit_logs (pharmacy_id, actor_id, action, entity_type, entity_id)
  select m.pharmacy_id, v_uid, 'sign_in', 'auth', v_uid::text
  from public.memberships m where m.user_id = v_uid and m.status = 'active';
  if not exists (select 1 from public.memberships m where m.user_id = v_uid and m.status = 'active') then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id) values (v_uid, 'sign_in', 'auth', v_uid::text);
  end if;
end;
$$;

insert into public.platform_settings (key, value) values
  ('trial.plan', '"pro"'::jsonb),
  ('billing.instructions', '"Pour renouveler votre abonnement, contactez l''équipe PharmaGest. Le paiement est enregistré dès sa confirmation."'::jsonb)
on conflict (key) do nothing;

revoke execute on function public.create_pharmacy_workspace(text, text, text, text, text, text) from public, anon;
revoke execute on function public.invite_member(uuid, text, text, boolean, uuid[]) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
revoke execute on function public.update_member(uuid, text, text, boolean, uuid[]) from public, anon;
revoke execute on function public.log_sign_in() from public, anon;
grant execute on function public.create_pharmacy_workspace(text, text, text, text, text, text) to authenticated;
grant execute on function public.invite_member(uuid, text, text, boolean, uuid[]) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.update_member(uuid, text, text, boolean, uuid[]) to authenticated;
grant execute on function public.log_sign_in() to authenticated;
grant execute on function public.is_slug_available(text) to anon, authenticated;
grant execute on function public.get_invitation(text) to anon, authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
