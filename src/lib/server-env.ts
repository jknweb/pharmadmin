import "server-only";
import { z } from "zod";

// Secrets : lus uniquement côté serveur. L'import de "server-only" fait échouer
// la compilation si ce fichier est importé par un composant client.
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  EMAIL_FROM: z.string().min(3).optional(),
});

export const serverEnv = serverSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM,
});

export function requireServerSecret<K extends keyof typeof serverEnv>(key: K): NonNullable<(typeof serverEnv)[K]> {
  const value = serverEnv[key];
  if (!value) {
    throw new Error(`Configuration manquante : la variable ${key} n'est pas définie sur le serveur.`);
  }
  return value as NonNullable<(typeof serverEnv)[K]>;
}
