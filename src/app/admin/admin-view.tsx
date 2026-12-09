"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { ToastProvider, useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, Select, SkeletonRows, Stat, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, label, statusLabels, todayIso } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";

type Pharmacy = Database["public"]["Functions"]["admin_pharmacies"]["Returns"][number];
type Stats = {
  pharmacies: Record<string, number> | null;
  subscriptions: Record<string, number> | null;
  signups_30d: number;
  users: number;
  mrr: number;
  payments_30d: number;
  trials_ending_7d: number;
};

export function AdminView() {
  return (
    <ToastProvider>
      <AdminContent />
    </ToastProvider>
  );
}

function AdminContent() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Pharmacy | null>(null);
  const q = useDebounced(query.trim());

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [stats, list] = await Promise.all([
      supabase.rpc("admin_platform_stats"),
      supabase.rpc("admin_pharmacies", { p_query: q || undefined, p_status: status || undefined }),
    ]);
    return { stats: unwrap(stats) as unknown as Stats, list: unwrap(list) };
  }, [q, status]);

  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorBox message={error} onRetry={reload} />
        <Link href="/espaces" className="text-sm text-brand-700 underline">
          Retour à mes pharmacies
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Administration de la plateforme</h1>
        <Link href="/espaces" className="text-sm text-brand-700 underline">
          Mes pharmacies
        </Link>
      </div>
      <p className="text-sm text-muted">
        Vue de gestion des abonnements uniquement. Les données commerciales des pharmacies (ventes, stocks, clients) ne sont accessibles que si la pharmacie a autorisé un
        accès support.
      </p>
      {data ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Pharmacies actives" value={data.stats.pharmacies?.active ?? 0} hint={`${data.stats.signups_30d} inscription(s) sur 30 j`} />
          <Stat label="Abonnements payants" value={data.stats.subscriptions?.active ?? 0} hint={`${data.stats.subscriptions?.trialing ?? 0} en essai`} />
          <Stat label="Revenu mensuel récurrent" value={formatMoney(Number(data.stats.mrr), "USD")} hint={`Encaissé 30 j : ${formatMoney(Number(data.stats.payments_30d), "USD")}`} tone="green" />
          <Stat label="Essais finissant sous 7 j" value={data.stats.trials_ending_7d} hint={`${data.stats.users} utilisateur(s) actifs`} tone="amber" />
        </div>
      ) : null}
      <BillingSettings />
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom, adresse ou ville" className="pl-9" aria-label="Rechercher" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40" aria-label="Statut">
          <option value="">Tous</option>
          <option value="trialing">En essai</option>
          <option value="active">Actifs</option>
          <option value="expired">Expirés</option>
          <option value="suspended">Suspendus</option>
        </Select>
      </div>
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.list.length === 0 ? <EmptyState title="Aucune pharmacie" /> : null}
      <ul className="flex flex-col gap-2">
        {data?.list.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setSelected(p)} className="w-full text-left">
              <Card className="flex flex-wrap items-center gap-2 text-sm hover:bg-canvas">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted">
                    {p.owner_email ?? "-"} · {p.city ?? "-"} · créée le {formatDate(p.created_at)} · {p.branches} succ. · {p.users} util.
                  </p>
                </div>
                <Badge>{p.plan_name ?? "-"}</Badge>
                <Badge tone={p.subscription_status === "active" ? "green" : p.subscription_status === "trialing" ? "blue" : "red"}>{label(statusLabels, p.subscription_status)}</Badge>
                {p.status !== "active" ? <Badge tone="red">{label(statusLabels, p.status)}</Badge> : null}
              </Card>
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <PharmacyAdmin
          pharmacy={selected}
          onClose={() => setSelected(null)}
          onChanged={() => {
            setSelected(null);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}

function BillingSettings() {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { data } = useAsync(async () => (await supabaseBrowser().rpc("billing_info")).data as { instructions?: string | null; contact?: string | null } | null, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    const supabase = supabaseBrowser();
    const a = await supabase.rpc("admin_set_setting", { p_key: "billing.instructions", p_value: String(f.get("instructions")).trim() });
    const b = await supabase.rpc("admin_set_setting", { p_key: "billing.contact", p_value: String(f.get("contact")).trim() });
    setSaving(false);
    if (a.error || b.error) return toast.error(a.error ?? b.error);
    toast.success("Modalités de paiement enregistrées.");
  }

  return (
    <details className="rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] p-4">
      <summary className="cursor-pointer font-semibold">Modalités de paiement affichées aux pharmacies</summary>
      {data !== null ? (
        <form onSubmit={save} className="mt-3 flex flex-col gap-3" key={String(data?.instructions)}>
          <Field label="Instructions" hint="Numéros Mobile Money, coordonnées bancaires, référence à indiquer…">
            <Textarea name="instructions" defaultValue={data?.instructions ?? ""} rows={4} />
          </Field>
          <Field label="Contact">
            <Input name="contact" defaultValue={data?.contact ?? ""} placeholder="Téléphone ou email du service client" />
          </Field>
          <Button type="submit" loading={saving} className="w-fit">
            Enregistrer
          </Button>
        </form>
      ) : null}
    </details>
  );
}

function PharmacyAdmin({ pharmacy, onClose, onChanged }: { pharmacy: Pharmacy; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { data: plans } = useAsync(async () => unwrap(await supabaseBrowser().from("subscription_plans").select("code, name, currency, price_monthly, price_yearly").order("sort_order")), []);

  async function run(fn: () => PromiseLike<{ error: unknown }>, message: string) {
    setSaving(true);
    const res = await fn();
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(message);
    onChanged();
  }

  function setStatus(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(
      () => supabaseBrowser().rpc("admin_set_pharmacy_status", { p_pharmacy_id: pharmacy.id, p_status: String(f.get("status")), p_reason: String(f.get("reason") || "") || undefined }),
      "Statut mis à jour.",
    );
  }

  function extend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(
      () => supabaseBrowser().rpc("admin_extend_trial", { p_pharmacy_id: pharmacy.id, p_days: Number(f.get("days")), p_reason: String(f.get("reason")) }),
      "Essai prolongé.",
    );
  }

  function payment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!confirm("Confirmer l'enregistrement de ce paiement reçu ? L'abonnement sera activé pour la période.")) return;
    void run(
      () =>
        supabaseBrowser().rpc("admin_record_subscription_payment", {
          p_pharmacy_id: pharmacy.id,
          p_plan_code: String(f.get("plan")),
          p_billing_cycle: String(f.get("cycle")),
          p_amount: Number(f.get("amount")),
          p_currency: "USD",
          p_provider: String(f.get("provider")),
          p_reference: String(f.get("reference")).trim(),
          p_paid_at: new Date(`${f.get("paid_at")}T12:00:00`).toISOString(),
        }),
      "Paiement enregistré, abonnement activé.",
    );
  }

  return (
    <Modal open wide onClose={onClose} title={pharmacy.name}>
      <div className="flex flex-col gap-5 text-sm">
        <p className="text-muted">
          Formule {pharmacy.plan_name ?? "-"} · {label(statusLabels, pharmacy.subscription_status)}
          {pharmacy.trial_ends_at ? ` · essai jusqu'au ${formatDate(pharmacy.trial_ends_at)}` : ""}
          {pharmacy.current_period_end ? ` · période jusqu'au ${formatDate(pharmacy.current_period_end)}` : ""}
        </p>

        <form onSubmit={payment} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-3">
          <h3 className="font-semibold sm:col-span-3">Enregistrer un paiement reçu</h3>
          <Field label="Formule">
            <Select name="plan" defaultValue={pharmacy.plan_code ?? undefined}>
              {plans?.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({formatMoney(Number(p.price_monthly), p.currency)}/mois)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cycle">
            <Select name="cycle">
              <option value="monthly">Mensuel</option>
              <option value="yearly">Annuel</option>
            </Select>
          </Field>
          <Field label="Montant (USD)">
            <Input name="amount" type="number" min={0.01} step="0.01" required />
          </Field>
          <Field label="Moyen">
            <Select name="provider">
              <option value="mpesa">M-Pesa</option>
              <option value="airtel_money">Airtel Money</option>
              <option value="orange_money">Orange Money</option>
              <option value="bank_transfer">Virement</option>
              <option value="cash">Espèces</option>
            </Select>
          </Field>
          <Field label="Référence de transaction">
            <Input name="reference" required minLength={3} />
          </Field>
          <Field label="Date du paiement">
            <Input name="paid_at" type="date" defaultValue={todayIso()} max={todayIso()} required />
          </Field>
          <Button type="submit" loading={saving} className="sm:w-fit">
            Enregistrer le paiement
          </Button>
        </form>

        <form onSubmit={extend} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-3 sm:items-end">
          <h3 className="font-semibold sm:col-span-3">Prolonger l&apos;essai</h3>
          <Field label="Jours">
            <Input name="days" type="number" min={1} max={60} defaultValue={7} required />
          </Field>
          <Field label="Motif">
            <Input name="reason" required minLength={5} />
          </Field>
          <Button type="submit" variant="secondary" loading={saving}>
            Prolonger
          </Button>
        </form>

        <form onSubmit={setStatus} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-3 sm:items-end">
          <h3 className="font-semibold sm:col-span-3">Statut de la pharmacie</h3>
          <Field label="Statut">
            <Select name="status" defaultValue={pharmacy.status}>
              <option value="active">Active</option>
              <option value="suspended">Suspendue</option>
              <option value="closed">Fermée</option>
            </Select>
          </Field>
          <Field label="Motif (si suspension)">
            <Input name="reason" />
          </Field>
          <Button type="submit" variant="danger" loading={saving}>
            Appliquer
          </Button>
        </form>
      </div>
    </Modal>
  );
}
