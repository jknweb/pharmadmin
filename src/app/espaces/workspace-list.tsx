"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LogOut, Plus, ShieldCheck } from "lucide-react";
import { Badge, ButtonLink, ErrorBox, SkeletonRows } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, label, statusLabels } from "@/lib/format";

export function WorkspaceList() {
  const router = useRouter();
  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const { data: claims } = await supabase.auth.getClaims();
    if (!claims?.claims) {
      router.replace("/connexion?suite=/espaces");
      return null;
    }
    const [list, admin] = await Promise.all([
      supabase.rpc("my_workspaces"),
      supabase.from("platform_admins").select("user_id").maybeSingle(),
    ]);
    return { workspaces: unwrap(list), isAdmin: !!admin.data, email: claims.claims.email as string | undefined };
  }, []);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/connexion");
  }

  if (loading && !data) return <SkeletonRows rows={3} />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">Mes pharmacies</h1>
        {data.email ? <p className="text-sm text-muted">Connecté : {data.email}</p> : null}
      </div>
      {data.workspaces.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-5 text-sm text-muted">
          Vous n&apos;êtes membre d&apos;aucune pharmacie. Créez la vôtre, ou demandez une invitation à votre responsable.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.workspaces.map((w) => (
            <li key={w.pharmacy_id}>
              <Link href={`/${w.slug}`} className="flex items-center gap-3 rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] p-4 hover:bg-brand-50/50">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-100 font-bold text-brand-800">
                  {w.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{w.name}</span>
                  <span className="block text-xs text-muted">
                    {w.role_name}
                    {w.subscription_status === "trialing" && w.trial_ends_at ? ` · essai jusqu'au ${formatDate(w.trial_ends_at)}` : ""}
                  </span>
                </span>
                {w.pharmacy_status !== "active" || !["trialing", "active"].includes(w.subscription_status ?? "") ? (
                  <Badge tone="red">{label(statusLabels, w.pharmacy_status !== "active" ? w.pharmacy_status : w.subscription_status)}</Badge>
                ) : null}
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink href="/nouvelle-pharmacie" variant={data.workspaces.length ? "secondary" : "primary"}>
        <Plus aria-hidden className="size-4" /> Créer une pharmacie
      </ButtonLink>
      {data.isAdmin ? (
        <ButtonLink href="/admin" variant="soft">
          <ShieldCheck aria-hidden className="size-4" /> Administration de la plateforme
        </ButtonLink>
      ) : null}
      <button type="button" onClick={signOut} className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted">
        <LogOut aria-hidden className="size-4" /> Se déconnecter
      </button>
    </div>
  );
}
