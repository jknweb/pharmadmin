# PharmaGest

Plateforme SaaS de gestion de pharmacies : ventes, stocks par lot, péremptions, achats, rapports.
Conçue d'abord pour smartphone (Android en priorité), multi-pharmacies et multi-succursales.

Documentation :
- [Architecture, schéma, risques et plan](docs/ARCHITECTURE.md)
- [Politiques de sécurité RLS](docs/SECURITE_RLS.md)

## Prérequis

- Node.js 24 et npm 11
- Un projet Supabase
- Un compte Vercel relié au dépôt GitHub
- Une clé Resend pour les emails

## Installation locale

```bash
npm install
cp .env.example .env.local   # puis compléter les valeurs
npm run dev                  # http://localhost:3000
```

## Variables d'environnement

| Variable | Où la trouver | Exposée au navigateur |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API | oui |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys (clé `sb_publishable_...`) | oui |
| `NEXT_PUBLIC_APP_URL` | URL publique de l'application | oui |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > API Keys (clé secrète) | **non**, serveur uniquement |
| `RESEND_API_KEY` | Resend > API Keys | **non** |
| `EMAIL_FROM` | adresse d'un domaine vérifié dans Resend | **non** |

Les secrets ne sont lus que dans `src/lib/server-env.ts`, protégé par `server-only` : la compilation échoue si un composant client l'importe.

## Base de données

Les migrations sont dans `supabase/migrations/`, numérotées et appliquées dans l'ordre.
Avec la CLI Supabase :

```bash
npx supabase link --project-ref <ref-du-projet>
npx supabase db push
```

Test d'isolation multi-tenant : exécuter le contenu de `supabase/tests/rls_isolation.sql` dans l'éditeur SQL de Supabase.
Le résultat attendu est un message `RAPPORT RLS` avec `"failed": 0` (le test annule toutes ses écritures).

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build` | compilation de production |
| `npm test` | tests unitaires (Vitest) |
| `npm run typecheck` | vérification TypeScript |
| `npm run lint` | ESLint |

## Déploiement

Vercel déploie automatiquement la branche `main` depuis GitHub.
Renseigner les variables d'environnement dans Vercel > Project > Settings > Environment Variables
(les secrets uniquement pour les environnements Production et Preview, jamais préfixés par `NEXT_PUBLIC_`).

## Sauvegardes et restauration

- Supabase effectue des sauvegardes quotidiennes automatiques (offre Pro : 7 jours de rétention, restauration à un instant donné en option).
- Avant toute migration en production : sauvegarde manuelle depuis le tableau de bord Supabase.
- Restauration : Supabase > Database > Backups, puis vérification avec le test d'isolation.

## État d'avancement

Phase 1 terminée : projet initialisé, schéma complet (49 tables), RLS sur toutes les tables, 28 tests d'isolation réussis, 11 tests unitaires.
Voir le plan détaillé dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
