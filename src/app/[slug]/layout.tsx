import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Workspace } from "@/lib/workspace-types";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppShell } from "@/components/app-shell";
import { ToastProvider } from "@/components/toast";

// Espace de travail : données propres à l'utilisateur, rendues à chaque requête
export const instant = false;

export default function WorkspaceLayout({ children, params }: LayoutProps<"/[slug]">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <WorkspaceGate params={params}>{children}</WorkspaceGate>
    </Suspense>
  );
}

async function WorkspaceGate({ params, children }: { params: Promise<{ slug: string }>; children: React.ReactNode }) {
  // La session Supabase lit l'heure courante : rendu à la requête uniquement
  await connection();
  const { slug } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/connexion?suite=/${encodeURIComponent(slug)}`);

  const { data, error } = await supabase.rpc("get_workspace", { p_slug: slug });
  if (error) throw new Error("Impossible de charger la pharmacie.");
  if (!data) notFound();

  return (
    <ToastProvider>
      <WorkspaceProvider initial={data as unknown as Workspace}>
        <AppShell>{children}</AppShell>
      </WorkspaceProvider>
    </ToastProvider>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true" aria-label="Chargement de la pharmacie">
      <div className="h-16 bg-canvas" />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 p-4">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-line" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-card bg-surface" />
          ))}
        </div>
      </div>
    </div>
  );
}
