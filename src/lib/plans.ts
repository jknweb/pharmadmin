import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export type PublicPlan = Pick<
  Database["public"]["Tables"]["subscription_plans"]["Row"],
  "id" | "code" | "name" | "description" | "currency" | "price_monthly" | "price_yearly" | "features" | "max_branches" | "max_users"
>;

// Formules actives, lisibles sans connexion (politique RLS dédiée aux visiteurs)
export async function getPublicPlans(): Promise<PublicPlan[]> {
  const supabase = createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );
  const { data, error } = await supabase
    .from("subscription_plans")
    .select("id, code, name, description, currency, price_monthly, price_yearly, features, max_branches, max_users")
    .eq("is_active", true)
    .order("sort_order");
  if (error) throw new Error("Impossible de charger les formules d'abonnement.");
  return data;
}
