"use client";

import { useWorkspace } from "@/components/workspace-provider";
import { Badge, Card, ErrorBox, PageHeader, SkeletonRows } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, label, statusLabels } from "@/lib/format";

export function BillingView() {
  const { ws, pharmacyId } = useWorkspace();
  const sub = ws.subscription;

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [plans, payments, info] = await Promise.all([
      supabase.from("subscription_plans").select("id, code, name, description, currency, price_monthly, price_yearly, features, max_branches, max_users, max_products").eq("is_active", true).order("sort_order"),
      supabase.from("subscription_payments").select("id, amount, currency, billing_cycle, status, paid_at, period_start, period_end, provider, provider_reference").eq("pharmacy_id", pharmacyId).order("created_at", { ascending: false }).limit(50),
      supabase.rpc("billing_info"),
    ]);
    return { plans: unwrap(plans), payments: unwrap(payments), info: (info.data ?? {}) as { instructions?: string | null; contact?: string | null } };
  }, [pharmacyId]);

  const end = sub?.status === "trialing" ? sub.trial_ends_at : sub?.current_period_end;
  const active = sub && ["trialing", "active"].includes(sub.status);

  return (
    <>
      <PageHeader title="Abonnement" />
      <Card className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">Formule {sub?.plan.name ?? "-"}</h2>
          <Badge tone={active ? "green" : "red"}>{label(statusLabels, sub?.status)}</Badge>
          {sub && sub.status !== "trialing" ? <Badge>{sub.billing_cycle === "yearly" ? "Annuel" : "Mensuel"}</Badge> : null}
        </div>
        {end ? (
          <p className="text-sm text-muted">
            {sub?.status === "trialing" ? "Fin de l'essai gratuit" : active ? "Prochaine échéance" : "Expiré le"} : <strong className="text-ink">{formatDate(end)}</strong>
          </p>
        ) : null}
        <p className="text-sm text-muted">
          Limites : {sub?.plan.max_branches ?? "illimité"} succursale(s), {sub?.plan.max_users ?? "illimité"} utilisateur(s), {sub?.plan.max_products ?? "illimité"} produit(s).
        </p>
        {!ws.writable && !ws.support ? (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            L&apos;application est en consultation seule. Vos données sont conservées ; elles redeviennent modifiables dès le renouvellement.
          </p>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">Comment payer</h2>
        {loading && !data ? <SkeletonRows rows={1} /> : null}
        {data?.info.instructions ? (
          <p className="whitespace-pre-line text-sm">{data.info.instructions}</p>
        ) : data ? (
          <p className="text-sm text-muted">
            Le paiement en ligne n&apos;est pas encore disponible. Les modalités (Mobile Money, virement) n&apos;ont pas encore été renseignées par l&apos;équipe PharmaGest.
          </p>
        ) : null}
        {data?.info.contact ? <p className="text-sm">Contact : {data.info.contact}</p> : null}
        <p className="text-xs text-muted">
          Indiquez le nom de votre pharmacie ({ws.pharmacy.name}) dans la référence. L&apos;abonnement est activé dès que l&apos;équipe a enregistré votre paiement.
        </p>
      </Card>

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {data ? (
        <section className="grid gap-3 md:grid-cols-3">
          {data.plans.map((p) => (
            <Card key={p.id} className={`flex flex-col gap-2 ${p.code === sub?.plan.code ? "ring-2 ring-brand-500" : ""}`}>
              <div className="flex items-center gap-2">
                <p className="text-lg font-semibold">{p.name}</p>
                {p.code === sub?.plan.code ? <Badge tone="green">Actuelle</Badge> : null}
              </div>
              {p.description ? <p className="text-sm text-muted">{p.description}</p> : null}
              <p>
                <span className="text-xl font-bold">{formatMoney(Number(p.price_monthly), p.currency)}</span> <span className="text-sm text-muted">/ mois</span>
              </p>
              <p className="text-sm text-muted">ou {formatMoney(Number(p.price_yearly), p.currency)} par an</p>
              <ul className="text-sm">
                {(Array.isArray(p.features) ? p.features : []).filter((f): f is string => typeof f === "string").map((f) => (
                  <li key={f}>✓ {f}</li>
                ))}
              </ul>
            </Card>
          ))}
        </section>
      ) : null}

      {data ? (
        <Card>
          <h2 className="mb-2 font-semibold">Historique des paiements</h2>
          {data.payments.length === 0 ? <p className="text-sm text-muted">Aucun paiement enregistré.</p> : null}
          <ul className="flex flex-col gap-2 text-sm">
            {data.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-2 last:border-0">
                <span className="flex-1">
                  {formatDate(p.paid_at)} · {p.provider}
                  {p.provider_reference ? ` (${p.provider_reference})` : ""} · période du {formatDate(p.period_start)} au {formatDate(p.period_end)}
                </span>
                <Badge tone={p.status === "succeeded" ? "green" : "gray"}>{p.status === "succeeded" ? "Payé" : p.status}</Badge>
                <span className="font-semibold">{formatMoney(Number(p.amount), p.currency)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
