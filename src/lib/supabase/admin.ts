import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { requireServerSecret } from "@/lib/server-env";
import type { Database } from "./database.types";

// Client à privilèges élevés (contourne RLS). Réservé aux traitements serveur
// strictement contrôlés : webhooks de paiement, tâches planifiées.
// Ne jamais l'utiliser pour répondre directement à une demande d'utilisateur
// sans vérifier ses permissions au préalable.
export function createAdminClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    requireServerSecret("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
