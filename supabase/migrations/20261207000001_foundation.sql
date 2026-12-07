-- PharmaGest : fondations (schéma privé, extensions, fonctions utilitaires)

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create extension if not exists pg_trgm with schema extensions;

-- Met à jour la colonne updated_at
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Interdit toute modification ou suppression (registres immuables)
create or replace function private.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Les enregistrements de la table % ne peuvent pas être modifiés ni supprimés', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- Interdit de déplacer une ligne vers une autre pharmacie
create or replace function private.forbid_pharmacy_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.pharmacy_id is distinct from old.pharmacy_id then
    raise exception 'Le rattachement à une pharmacie ne peut pas être modifié'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
