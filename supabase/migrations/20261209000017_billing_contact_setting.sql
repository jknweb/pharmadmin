-- Autorise la clé billing.contact dans les paramètres de la plateforme
do $$
declare
  v_def text;
begin
  select pg_get_functiondef('public.admin_set_setting(text, jsonb)'::regprocedure) into v_def;
  v_def := replace(v_def, '''billing.instructions'')', '''billing.instructions'', ''billing.contact'')');
  execute v_def;
end;
$$;
