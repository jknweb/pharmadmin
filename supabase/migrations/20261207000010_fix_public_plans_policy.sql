-- Les visiteurs anonymes n'ont pas accès au schéma privé : politique séparée
-- pour la liste publique des formules.

drop policy subscription_plans_select_public on public.subscription_plans;

create policy subscription_plans_select_anon on public.subscription_plans for select to anon
  using (is_active);

create policy subscription_plans_select_authenticated on public.subscription_plans for select to authenticated
  using (is_active or (select private.is_platform_admin()));
