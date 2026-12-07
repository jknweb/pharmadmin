# Politiques de sécurité (RLS)

Fichier source : `supabase/migrations/20261207000008_security_rls.sql`.

## Fonctions d'appartenance (schéma `private`, non exposé par l'API)

| Fonction | Rôle |
|---|---|
| `private.member_pharmacy_ids()` | Pharmacies où l'utilisateur est membre actif (pharmacie non fermée) |
| `private.pharmacies_with_permission(code)` | Pharmacies où il détient la permission. Une autorisation d'assistance active ajoute la pharmacie pour les permissions de consultation uniquement |
| `private.writable_pharmacies_with_permission(code)` | Idem, limité aux pharmacies actives avec un abonnement ou un essai valide (3 jours de grâce). Jamais via l'assistance |
| `private.accessible_branch_ids()` | Succursales accessibles : toutes, ou seulement celles attribuées au membre |
| `private.is_platform_admin()` | L'utilisateur figure dans `platform_admins` |
| `private.has_permission(p, code)`, `private.can_write(p, code)` | Vérifications ponctuelles pour les fonctions métier |

Toutes sont `security definer`, `stable`, avec `search_path` vide. Les politiques les utilisent sous la forme
`pharmacy_id in (select private.xxx(...))`, évaluée une seule fois par requête.

## Règles par table

| Table | Lecture | Écriture depuis le navigateur |
|---|---|---|
| `pharmacies` | membres, admin plateforme | `settings.manage`, colonnes d'identité seulement (pas le statut, ni le slug) |
| `branches` | succursales accessibles, ou `branches.manage` | `branches.manage` |
| `profiles` | soi-même et collègues | soi-même (nom, téléphone, avatar) |
| `roles`, `role_permissions`, `permissions` | membres | aucune (fonctions serveur) |
| `memberships`, `membership_branches` | soi-même, ou `staff.view` | aucune (fonctions serveur, contrôle anti-escalade) |
| `categories`, `manufacturers`, `products`, `product_units` | `products.view` | `products.manage`, sans suppression (archivage) |
| `product_costs` | `products.view_costs` | `products.manage` et `products.view_costs` |
| `suppliers` / `customers` | `suppliers.view` / `customers.view` | `suppliers.manage` / `customers.manage` |
| `product_batches`, `stock_movements` | `stock.view` et succursale accessible | aucune |
| `stock_transfers` et lignes | `stock.view` et succursale d'origine ou de destination accessible | aucune |
| `inventory_sessions` et lignes | `inventory.manage` et succursale accessible | aucune |
| achats (commandes, réceptions, factures, paiements) | `purchases.view` | aucune |
| `payment_methods` | membres | `settings.manage` |
| `exchange_rates` | membres | ajout seulement, `exchange_rates.manage` |
| `cash_registers` | succursale accessible | `settings.manage` |
| `cash_sessions` et soldes | `cash.view_all`, ou sa propre session avec `cash.open_close` | aucune |
| `sales` et lignes, paiements, retours | `sales.view_all`, ou ses propres ventes avec `sales.view_own`, succursale accessible | aucune |
| `sale_item_batches` (coûts) | `reports.financial` ou `stock.view` | aucune |
| `expenses` | `expenses.view`, ou ses propres dépenses | ajout, `expenses.create`, au nom de l'utilisateur |
| `subscription_plans` | tous (formules actives), admin (toutes) | admin plateforme |
| `subscriptions`, `subscription_payments` | `billing.view`, admin | aucune (serveur après confirmation du prestataire) |
| `notifications` | destinataire, équipe avec `notifications.view`, annonces globales | admin : annonces globales |
| `audit_logs` | `audit.view` ; admin pour les événements plateforme | aucune (déclencheurs) |
| `platform_settings` | admin | admin |
| `document_sequences` | aucune | aucune |

En complément des politiques, les droits SQL sont restreints colonne par colonne : le navigateur ne peut pas modifier un `pharmacy_id`, un statut d'abonnement ou un champ `created_by`.
Un déclencheur refuse aussi tout changement de `pharmacy_id` sur une ligne existante.

## Test automatisé

`supabase/tests/rls_isolation.sql` crée deux pharmacies et cinq comptes dans une transaction, tente 28 accès croisés, puis annule tout.
Dernière exécution : 28 vérifications réussies, 0 échec.

Couvre : lecture et écriture croisées, `pharmacy_id` forgé, déplacement d'une ligne vers une autre pharmacie, suppression interdite,
écriture directe du stock, auto-ajout comme membre, masquage des coûts au caissier, utilisateur sans pharmacie,
administrateur avec et sans autorisation d'assistance, essai expiré, pharmacie suspendue, visiteur anonyme.
