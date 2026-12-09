"use client";

import { createClient } from "./client";

// Une seule instance du client navigateur pour toute l'application
let client: ReturnType<typeof createClient> | null = null;

export function supabaseBrowser() {
  if (!client) client = createClient();
  return client;
}
