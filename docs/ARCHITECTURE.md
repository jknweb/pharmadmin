# PharmaGest : architecture

## 1. Environnement constaté (7 décembre 2026)

| Élément | Version / état |
|---|---|
| Node.js | 24.13 |
| npm | 11.6 |
| Next.js | 16.5 (App Router, Turbopack, Cache Components, `proxy.ts` remplace `middleware.ts`) |
| React | 19.3 |
| TypeScript | 5, mode strict |
| Tailwind CSS | 4.3 |
| Supabase | projet `oywlhjgypbkvwbougnci` (région eu-west-1, Postgres 17) |
| Vercel | équipe « Kalombo's projects », offre Hobby, liée à GitHub |
| Resend | clé limitée à l'envoi d'emails |
| GitHub | `jknweb/pharmadmin` |

Bibliothèques retenues : `@supabase/ssr`, `@supabase/supabase-js`, `zod` 4, `react-hook-form`,
`@tanstack/react-table`, `recharts`, `lucide-react`, `resend`, `vitest`.
Les composants d'interface seront construits sur des primitives accessibles (Radix via shadcn/ui) à partir de la phase 2.

## 2. Vue d'ensemble

```
Navigateur / PWA (mobile d'abord)
   │  clé publique Supabase uniquement
   ▼
Next.js sur Vercel
   ├─ proxy.ts : rafraîchit la session (confort, pas une barrière de sécurité)
   ├─ Server Components : lectures avec la session de l'utilisateur (RLS appliquée)
   ├─ Server Actions / Route Handlers : validation Zod, puis appel des fonctions SQL
   └─ Webhooks paiements, tâches planifiées : client service_role, côté serveur seulement
   ▼
Supabase
   ├─ Auth (email + mot de passe, confirmation d'email)
   ├─ PostgreSQL + RLS sur toutes les tables
   ├─ Fonctions SQL transactionnelles (ventes, réceptions, transferts, inventaires)
   └─ Journal d'audit par déclencheurs
```

### Principes de sécurité

1. **Identité** : uniquement `auth.uid()` issu du jeton signé. Aucun `pharmacy_id` envoyé par le navigateur n'est cru :
   chaque politique vérifie que la ligne appartient à une pharmacie où l'utilisateur est membre actif avec la bonne permission.
2. **Clés étrangères composites** `(x_id, pharmacy_id)` : une vente ne peut pas référencer un produit, un lot ou une succursale d'une autre pharmacie, même par erreur de code.
3. **Opérations sensibles côté base** : stock, ventes, paiements et mouvements ne sont jamais écrits directement par le navigateur.
   Ils passent par des fonctions SQL `security definer` qui revérifient les permissions, recalculent prix et totaux, verrouillent les lots et écrivent tout dans une seule transaction.
4. **Registres immuables** : `stock_movements`, `payments`, `exchange_rates`, `supplier_payments`, `audit_logs` refusent toute modification ou suppression. Une annulation crée une opération inverse.
5. **Idempotence** : chaque vente et chaque retour porte un `client_request_id` unique, ce qui bloque les doubles validations et les doublons de synchronisation hors connexion.
6. **Coûts masqués** : les prix d'achat sont dans `product_costs` et les lots, réservés aux rôles autorisés. Un caissier ne voit ni coûts ni marges.
7. **Administration centrale sans accès commercial** : l'administrateur voit la liste des pharmacies et les abonnements, pas les produits ni les ventes.
   Une assistance exige une autorisation de la pharmacie (`support_access_grants`), limitée à 72 h, en lecture seule, et tracée dans le journal d'audit.
8. **Abonnement** : une pharmacie suspendue ou dont l'abonnement a expiré (après 3 jours de grâce) garde la lecture de ses données mais ne peut plus écrire.

### Quantités et montants

- Stock en **unité de base entière** (comprimé, flacon...). Les conditionnements (`product_units`) convertissent par un facteur entier : aucune quantité fractionnaire possible.
- Montants en `numeric(14,2)`, coûts unitaires en `numeric(14,4)`, taux en `numeric(18,6)`. Côté TypeScript, calculs d'affichage en centimes entiers.
- Chiffre d'affaires (`sales.total`), coût des marchandises vendues (`sale_item_batches.unit_cost × quantité`), marge brute et bénéfice net (marge brute moins dépenses) sont calculés séparément et jamais confondus.

## 3. Schéma de la base

49 tables, toutes sous RLS. Migrations versionnées dans `supabase/migrations/`.

| Domaine | Tables |
|---|---|
| Locataires | `pharmacies`, `branches`, `profiles`, `memberships`, `membership_branches` |
| Droits | `roles`, `permissions`, `role_permissions`, `platform_admins`, `support_access_grants` |
| Catalogue | `categories`, `manufacturers`, `products`, `product_units`, `product_costs`, `suppliers`, `customers` |
| Stock | `product_batches`, `stock_movements`, `stock_transfers`, `stock_transfer_items`, `inventory_sessions`, `inventory_items` |
| Achats | `purchase_orders`, `purchase_items`, `purchase_receipts`, `purchase_receipt_items`, `supplier_invoices`, `supplier_payments` |
| Caisse et ventes | `payment_methods`, `exchange_rates`, `cash_registers`, `cash_sessions`, `cash_session_balances`, `sales`, `sale_items`, `sale_item_batches`, `payments`, `sale_returns`, `sale_return_items`, `expenses` |
| Plateforme | `subscription_plans`, `subscriptions`, `subscription_payments`, `notifications`, `notification_reads`, `audit_logs`, `platform_settings`, `document_sequences` |

Relations clés :

```
pharmacies 1─n branches 1─n product_batches n─1 products
pharmacies 1─n memberships n─1 roles 1─n role_permissions n─1 permissions
product_batches 1─n stock_movements          (registre signé : +entrée / -sortie)
sales 1─n sale_items 1─n sale_item_batches n─1 product_batches   (allocation FEFO + coût)
sales 1─n payments (in / out)                 sales 1─n sale_returns
purchase_orders 1─n purchase_items 1─n purchase_receipt_items n─1 product_batches
cash_registers 1─n cash_sessions 1─n cash_session_balances (par devise)
pharmacies 1─1 subscriptions n─1 subscription_plans
```

Rôles système : Propriétaire (toutes permissions), Gérant (sauf abonnement, succursales, paramètres), Pharmacien, Gestionnaire de stock, Caissier.
42 permissions, détaillées dans `supabase/migrations/20261207000009_reference_data.sql`.

## 4. Risques techniques identifiés

| Risque | Mesure |
|---|---|
| Fuite de données entre pharmacies | RLS partout, clés composites, test d'isolation automatisé (28 vérifications) à relancer à chaque migration |
| Stock négatif ou incohérent en cas de ventes simultanées | Fonctions SQL avec `select ... for update` sur les lots, contrainte `quantity_remaining >= 0` |
| Double validation d'une vente (double clic, réseau instable) | `client_request_id` unique par pharmacie |
| Vente d'un lot périmé | Allocation FEFO côté base qui exclut les lots expirés ; contrôle répété dans la transaction |
| Montants falsifiés depuis le navigateur | Le serveur recalcule prix, remises (plafond par permission) et totaux |
| Taux de change modifié après coup | Taux historisés et immuables ; chaque paiement fige le taux utilisé |
| Mode hors connexion | File locale chiffrée, opérations identifiées, validation serveur à la reconnexion, aucune confirmation avant réponse du serveur |
| Paiements Mobile Money | Aucun paiement simulé : statut « payé » uniquement sur webhook vérifié du prestataire (M-Pesa, Airtel, Orange, agrégateur à choisir) |
| Montée en charge | Fonctions d'appartenance évaluées une fois par requête, index par `pharmacy_id` ; index des clés étrangères à compléter en phase 12 |
| Connexions lentes | Rendu serveur partiel, pagination, JavaScript réduit, cache des ressources statiques |
| Offre Vercel Hobby | Réservée à un usage non commercial : passer en Pro avant la commercialisation |

## 5. Plan de développement

| Phase | Contenu | État |
|---|---|---|
| 1 | Architecture, initialisation, Supabase, schéma, RLS, tests d'isolation | **Terminée** |
| 2 | Authentification, inscription d'une pharmacie (fonction `create_pharmacy_workspace`), confirmation d'email via Resend, sélection de pharmacie | À faire |
| 3 | Administration centrale, formules, abonnements, autorisations d'assistance | À faire |
| 4 | Interface pharmacie mobile (barre de navigation inférieure), tableau de bord | À faire |
| 5 | Produits, catégories, conditionnements, lots, mouvements, import CSV/Excel | À faire |
| 6 | Fournisseurs, bons de commande, réceptions partielles, factures, dettes | À faire |
| 7 | Caisse mobile, scan caméra, ventes FEFO, paiements multi-devises, reçus, retours | À faire |
| 8 | Péremptions, alertes, inventaires et écarts | À faire |
| 9 | Personnel, permissions, succursales, transferts | À faire |
| 10 | Rapports et exports PDF, Excel, CSV | À faire |
| 11 | PWA, hors connexion, notifications (application, email, WhatsApp) | À faire |
| 12 | Tests de bout en bout, sécurité, performance, déploiement | À faire |
