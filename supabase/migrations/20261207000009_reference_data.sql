-- PharmaGest : données de référence (permissions, rôles système, formules)

insert into public.permissions (code, module, label) values
  ('dashboard.view', 'Tableau de bord', 'Voir le tableau de bord'),
  ('products.view', 'Produits', 'Voir les produits'),
  ('products.manage', 'Produits', 'Créer et modifier les produits'),
  ('products.import', 'Produits', 'Importer des produits'),
  ('products.view_costs', 'Produits', 'Voir les prix d''achat et les coûts'),
  ('stock.view', 'Stocks', 'Voir les stocks et les lots'),
  ('stock.receive', 'Stocks', 'Enregistrer des entrées de stock'),
  ('stock.adjust', 'Stocks', 'Ajuster le stock (pertes, corrections)'),
  ('stock.transfer', 'Stocks', 'Transférer du stock entre succursales'),
  ('inventory.manage', 'Stocks', 'Réaliser des inventaires'),
  ('inventory.validate', 'Stocks', 'Valider les inventaires et leurs écarts'),
  ('expiry.view', 'Péremption', 'Voir les péremptions'),
  ('expiry.manage', 'Péremption', 'Traiter les produits périmés'),
  ('suppliers.view', 'Achats', 'Voir les fournisseurs'),
  ('suppliers.manage', 'Achats', 'Gérer les fournisseurs'),
  ('purchases.view', 'Achats', 'Voir les achats'),
  ('purchases.manage', 'Achats', 'Créer et recevoir les commandes'),
  ('supplier_payments.manage', 'Achats', 'Enregistrer les paiements fournisseurs'),
  ('sales.create', 'Ventes', 'Effectuer des ventes'),
  ('sales.view_own', 'Ventes', 'Voir ses propres ventes'),
  ('sales.view_all', 'Ventes', 'Voir toutes les ventes'),
  ('sales.discount', 'Ventes', 'Accorder des remises'),
  ('sales.void', 'Ventes', 'Annuler des ventes'),
  ('sales.refund', 'Ventes', 'Effectuer des retours et remboursements'),
  ('cash.open_close', 'Caisse', 'Ouvrir et fermer sa caisse'),
  ('cash.view_all', 'Caisse', 'Voir toutes les sessions de caisse'),
  ('expenses.create', 'Caisse', 'Enregistrer des dépenses'),
  ('expenses.view', 'Caisse', 'Voir toutes les dépenses'),
  ('customers.view', 'Clients', 'Voir les clients'),
  ('customers.manage', 'Clients', 'Gérer les clients'),
  ('reports.view', 'Rapports', 'Voir les rapports d''activité'),
  ('reports.financial', 'Rapports', 'Voir les marges, coûts et résultats'),
  ('staff.view', 'Personnel', 'Voir le personnel'),
  ('staff.manage', 'Personnel', 'Gérer le personnel et les accès'),
  ('branches.manage', 'Succursales', 'Gérer les succursales'),
  ('settings.view', 'Paramètres', 'Voir les paramètres'),
  ('settings.manage', 'Paramètres', 'Modifier les paramètres'),
  ('exchange_rates.manage', 'Paramètres', 'Modifier les taux de change'),
  ('billing.view', 'Abonnement', 'Voir l''abonnement et les factures'),
  ('billing.manage', 'Abonnement', 'Gérer l''abonnement'),
  ('audit.view', 'Sécurité', 'Voir le journal d''activité'),
  ('notifications.view', 'Notifications', 'Voir les notifications de la pharmacie');

insert into public.roles (code, name, description, is_system, rank) values
  ('owner', 'Propriétaire', 'Accès complet à la pharmacie', true, 0),
  ('manager', 'Gérant', 'Gestion quotidienne, sans l''abonnement ni les paramètres sensibles', true, 10),
  ('pharmacist', 'Pharmacien', 'Dispensation, produits, péremptions et ventes', true, 20),
  ('stock_keeper', 'Gestionnaire de stock', 'Entrées, inventaires, transferts et fournisseurs', true, 30),
  ('cashier', 'Caissier', 'Ventes et caisse', true, 40);

-- Propriétaire : toutes les permissions
insert into public.role_permissions (role_id, permission_code)
select r.id, p.code from public.roles r cross join public.permissions p
where r.pharmacy_id is null and r.code = 'owner';

-- Gérant : tout sauf abonnement, succursales et paramètres sensibles
insert into public.role_permissions (role_id, permission_code)
select r.id, p.code from public.roles r cross join public.permissions p
where r.pharmacy_id is null and r.code = 'manager'
  and p.code not in ('billing.manage', 'branches.manage', 'settings.manage');

insert into public.role_permissions (role_id, permission_code)
select r.id, x.code from public.roles r
cross join (values
  ('dashboard.view'), ('products.view'), ('products.manage'), ('stock.view'), ('stock.receive'),
  ('inventory.manage'), ('expiry.view'), ('expiry.manage'), ('suppliers.view'), ('purchases.view'),
  ('sales.create'), ('sales.view_all'), ('sales.discount'), ('sales.refund'),
  ('cash.open_close'), ('expenses.create'), ('customers.view'), ('customers.manage'),
  ('reports.view'), ('notifications.view')
) as x(code)
where r.pharmacy_id is null and r.code = 'pharmacist';

insert into public.role_permissions (role_id, permission_code)
select r.id, x.code from public.roles r
cross join (values
  ('dashboard.view'), ('products.view'), ('products.manage'), ('products.import'), ('products.view_costs'),
  ('stock.view'), ('stock.receive'), ('stock.adjust'), ('stock.transfer'), ('inventory.manage'),
  ('expiry.view'), ('expiry.manage'), ('suppliers.view'), ('suppliers.manage'),
  ('purchases.view'), ('purchases.manage'), ('notifications.view')
) as x(code)
where r.pharmacy_id is null and r.code = 'stock_keeper';

insert into public.role_permissions (role_id, permission_code)
select r.id, x.code from public.roles r
cross join (values
  ('products.view'), ('sales.create'), ('sales.view_own'), ('cash.open_close'),
  ('expenses.create'), ('customers.view'), ('customers.manage'), ('notifications.view')
) as x(code)
where r.pharmacy_id is null and r.code = 'cashier';

-- Formules initiales : prix modifiables depuis l'administration centrale
insert into public.subscription_plans
  (code, name, description, price_monthly, price_yearly, max_branches, max_users, max_products, features, sort_order)
values
  ('essentiel', 'Essentiel', 'Une officine, l''essentiel de la gestion', 25, 250, 1, 3, 3000,
    '["Ventes et caisse", "Stocks et lots", "Péremptions", "Rapports de base"]', 1),
  ('pro', 'Pro', 'Pour les pharmacies avec une équipe', 49, 490, 2, 10, 10000,
    '["Tout Essentiel", "Achats et fournisseurs", "Inventaires", "Rapports financiers", "Exports"]', 2),
  ('reseau', 'Réseau', 'Plusieurs succursales et pilotage consolidé', 99, 990, 10, 50, null,
    '["Tout Pro", "Multi-succursales", "Transferts de stock", "Résultats consolidés"]', 3);

insert into public.platform_settings (key, value) values
  ('trial.days', '14'::jsonb),
  ('subscription.grace_days', '3'::jsonb),
  ('platform.name', '"PharmaGest"'::jsonb);
