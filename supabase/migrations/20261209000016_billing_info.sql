-- Informations de paiement de l'abonnement, saisies par l'administrateur de la
-- plateforme (clés billing.instructions et billing.contact) et lisibles par les
-- membres connectés. Aucun paiement n'est simulé : l'administrateur enregistre
-- les paiements reçus avec admin_record_subscription_payment.
create or replace function public.billing_info()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'instructions', (select value #>> '{}' from public.platform_settings where key = 'billing.instructions'),
    'contact', (select value #>> '{}' from public.platform_settings where key = 'billing.contact')
  );
$$;

revoke execute on function public.billing_info() from public, anon;
grant execute on function public.billing_info() to authenticated;
