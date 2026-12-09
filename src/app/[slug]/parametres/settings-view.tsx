"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader, Select, SkeletonRows, Tabs, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime } from "@/lib/format";

type Tab = "pharmacy" | "rules" | "rates" | "payments" | "branches" | "support";

export function SettingsView() {
  const { can } = useWorkspace();
  const [tab, setTab] = useState<Tab>("pharmacy");
  const options: { value: Tab; label: string }[] = [
    { value: "pharmacy", label: "Pharmacie" },
    { value: "rules", label: "Règles" },
    ...(can("exchange_rates.manage") || can("settings.view") ? [{ value: "rates" as const, label: "Taux de change" }] : []),
    { value: "payments", label: "Modes de paiement" },
    ...(can("branches.manage") || can("settings.manage") ? [{ value: "branches" as const, label: "Succursales et caisses" }] : []),
    ...(can("settings.manage") ? [{ value: "support" as const, label: "Accès support" }] : []),
  ];
  return (
    <>
      <PageHeader title="Réglages de la pharmacie" />
      <Tabs value={tab} onChange={setTab} options={options} />
      {tab === "pharmacy" ? <PharmacyInfo /> : null}
      {tab === "rules" ? <Rules /> : null}
      {tab === "rates" ? <Rates /> : null}
      {tab === "payments" ? <PaymentMethods /> : null}
      {tab === "branches" ? <Branches /> : null}
      {tab === "support" ? <Support /> : null}
    </>
  );
}

function PharmacyInfo() {
  const { ws, pharmacyId, canWrite, reload } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const p = ws.pharmacy;
  const manage = canWrite("settings.manage");

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? "").trim() || null;
    setSaving(true);
    const res = await supabaseBrowser()
      .from("pharmacies")
      .update({
        name: String(f.get("name")).trim(),
        legal_name: t("legal_name"),
        tax_id: t("tax_id"),
        license_number: t("license_number"),
        phone: t("phone"),
        email: t("email"),
        address: t("address"),
        city: t("city"),
      })
      .eq("id", pharmacyId);
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Informations enregistrées.");
    await reload();
  }

  return (
    <Card>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <fieldset disabled={!manage} className="contents">
          <Field label="Nom commercial">
            <Input name="name" defaultValue={p.name} required />
          </Field>
          <Field label="Raison sociale">
            <Input name="legal_name" defaultValue={p.legal_name ?? ""} />
          </Field>
          <Field label="N° d'autorisation">
            <Input name="license_number" defaultValue={p.license_number ?? ""} />
          </Field>
          <Field label="N° impôt / RCCM">
            <Input name="tax_id" defaultValue={p.tax_id ?? ""} />
          </Field>
          <Field label="Téléphone">
            <Input name="phone" type="tel" defaultValue={p.phone ?? ""} />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={p.email ?? ""} />
          </Field>
          <Field label="Adresse">
            <Input name="address" defaultValue={p.address ?? ""} />
          </Field>
          <Field label="Ville">
            <Input name="city" defaultValue={p.city ?? ""} />
          </Field>
          <p className="text-sm text-muted sm:col-span-2">
            Devise de base : <strong>{p.base_currency}</strong>
            {p.secondary_currency ? (
              <>
                {" "}
                · devise secondaire : <strong>{p.secondary_currency}</strong>
              </>
            ) : null}{" "}
            · fuseau : {p.timezone}. Ces valeurs sont fixées à la création, car elles servent à tous les montants enregistrés.
          </p>
          {manage ? (
            <Button type="submit" loading={saving} className="sm:w-fit">
              Enregistrer
            </Button>
          ) : null}
        </fieldset>
      </form>
    </Card>
  );
}

function Rules() {
  const { ws, pharmacyId, canWrite, reload } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const s = ws.pharmacy.settings ?? {};
  const manage = canWrite("settings.manage");

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const thresholds = String(f.get("thresholds"))
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    setSaving(true);
    const res = await supabaseBrowser().rpc("update_pharmacy_settings", {
      p_pharmacy_id: pharmacyId,
      p_settings: {
        expiry_thresholds_days: thresholds,
        max_discount_percent: Number(f.get("discount")),
        allow_customer_credit: f.get("credit") === "on",
        receipt_footer: String(f.get("footer") ?? ""),
      },
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Règles enregistrées.");
    await reload();
  }

  return (
    <Card>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <fieldset disabled={!manage} className="contents">
          <Field label="Seuils d'alerte de péremption (jours)" hint="Séparés par des virgules, ex. 7, 15, 30, 60, 90">
            <Input name="thresholds" defaultValue={(s.expiry_thresholds_days ?? [7, 15, 30, 60, 90]).join(", ")} required />
          </Field>
          <Field label="Remise maximale par ligne (%)" hint="0 interdit toute remise">
            <Input name="discount" type="number" min={0} max={100} step="0.5" defaultValue={s.max_discount_percent ?? 0} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="credit" defaultChecked={!!s.allow_customer_credit} className="size-5 accent-brand-700" />
            Autoriser la vente à crédit (dans la limite du plafond de chaque client)
          </label>
          <Field label="Pied de ticket" className="sm:col-span-2">
            <Textarea name="footer" defaultValue={s.receipt_footer ?? ""} maxLength={300} rows={2} placeholder="Merci de votre visite. Les médicaments ne sont ni repris ni échangés." />
          </Field>
          {manage ? (
            <Button type="submit" loading={saving} className="sm:w-fit">
              Enregistrer
            </Button>
          ) : null}
        </fieldset>
      </form>
    </Card>
  );
}

function Rates() {
  const { ws, pharmacyId, currency, canWrite } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const target = ws.pharmacy.secondary_currency;

  const { data, error, reload } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("exchange_rates")
      .select("id, from_currency, to_currency, rate, effective_at")
      .eq("pharmacy_id", pharmacyId)
      .order("effective_at", { ascending: false })
      .limit(30);
    return unwrap(res);
  }, [pharmacyId]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setSaving(true);
    const res = await supabaseBrowser().rpc("set_exchange_rate", {
      p_pharmacy_id: pharmacyId,
      p_to_currency: String(f.get("to")),
      p_rate: Number(f.get("rate")),
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Taux enregistré : il s'applique aux prochaines opérations.");
    form.reset();
    void reload();
  }

  return (
    <Card className="flex flex-col gap-4">
      {canWrite("exchange_rates.manage") ? (
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-3 sm:items-end">
          <Field label="Devise">
            <Select name="to" defaultValue={target ?? "CDF"}>
              {["CDF", "USD", "EUR"].filter((c) => c !== currency).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={`1 ${currency} =`}>
            <Input name="rate" type="number" min={0.000001} step="any" required inputMode="decimal" />
          </Field>
          <Button type="submit" loading={saving}>
            Mettre à jour le taux
          </Button>
        </form>
      ) : null}
      <p className="text-xs text-muted">Chaque vente garde le taux utilisé au moment du paiement : changer le taux ne modifie pas l&apos;historique.</p>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {data?.length === 0 ? <p className="text-sm text-muted">Aucun taux enregistré.</p> : null}
      <ul className="flex flex-col divide-y divide-line text-sm">
        {data?.map((r, i) => (
          <li key={r.id} className="flex items-center gap-2 py-2">
            <span className="flex-1">
              1 {r.from_currency} = <strong>{Number(r.rate)}</strong> {r.to_currency}
            </span>
            {i === 0 || data.findIndex((x) => x.to_currency === r.to_currency) === i ? <Badge tone="green">En vigueur</Badge> : null}
            <span className="text-xs text-muted">{formatDateTime(r.effective_at)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PaymentMethods() {
  const { pharmacyId, canWrite } = useWorkspace();
  const toast = useToast();
  const { data, error, reload } = useAsync(async () => {
    return unwrap(await supabaseBrowser().from("payment_methods").select("id, code, name, kind, currency, is_active, sort_order").eq("pharmacy_id", pharmacyId).order("sort_order"));
  }, [pharmacyId]);
  const manage = canWrite("settings.manage");

  async function toggle(id: string, is_active: boolean) {
    const res = await supabaseBrowser().from("payment_methods").update({ is_active }).eq("id", id);
    if (res.error) return toast.error(res.error);
    void reload();
  }

  async function rename(id: string, name: string) {
    if (!name.trim()) return;
    const res = await supabaseBrowser().from("payment_methods").update({ name: name.trim() }).eq("id", id);
    if (res.error) return toast.error(res.error);
    toast.success("Nom mis à jour.");
    void reload();
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows rows={4} />;
  return (
    <Card>
      <ul className="flex flex-col divide-y divide-line text-sm">
        {data.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
            <Input defaultValue={m.name} disabled={!manage} onBlur={(e) => e.target.value !== m.name && rename(m.id, e.target.value)} className="max-w-56" aria-label="Nom du mode" />
            <span className="text-xs text-muted">{m.currency ?? "USD ou CDF"}</span>
            {m.kind === "customer_credit" ? (
              <span className="ml-auto text-xs text-muted">Activé par la règle « vente à crédit »</span>
            ) : (
              <label className="ml-auto flex items-center gap-2">
                <input type="checkbox" checked={m.is_active} disabled={!manage} onChange={(e) => toggle(m.id, e.target.checked)} className="size-5 accent-brand-700" />
                Actif
              </label>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Les paiements Mobile Money sont saisis avec leur référence de transaction : aucun prélèvement n&apos;est effectué par l&apos;application.</p>
    </Card>
  );
}

function Branches() {
  const { pharmacyId, canWrite, reload: reloadWs } = useWorkspace();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const { data, error, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [branches, registers] = await Promise.all([
      supabase.from("branches").select("id, name, code, city, address, phone, status, is_main").eq("pharmacy_id", pharmacyId).order("is_main", { ascending: false }).order("name"),
      supabase.from("cash_registers").select("id, name, branch_id, status").eq("pharmacy_id", pharmacyId).order("name"),
    ]);
    return { branches: unwrap(branches), registers: unwrap(registers) };
  }, [pharmacyId]);

  async function addBranch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await supabaseBrowser()
      .from("branches")
      .insert({
        pharmacy_id: pharmacyId,
        name: String(f.get("name")).trim(),
        code: String(f.get("code")).trim().toUpperCase(),
        city: String(f.get("city") || "").trim() || null,
        address: String(f.get("address") || "").trim() || null,
        phone: String(f.get("phone") || "").trim() || null,
      });
    if (res.error) return toast.error(res.error);
    toast.success("Succursale créée avec sa caisse.");
    setAdding(false);
    await Promise.all([reload(), reloadWs()]);
  }

  async function addRegister(branchId: string) {
    const name = prompt("Nom de la nouvelle caisse :", "Caisse 2");
    if (!name?.trim()) return;
    const res = await supabaseBrowser().from("cash_registers").insert({ pharmacy_id: pharmacyId, branch_id: branchId, name: name.trim() });
    if (res.error) return toast.error(res.error);
    void reload();
  }

  async function setBranchStatus(id: string, status: string) {
    const res = await supabaseBrowser().from("branches").update({ status }).eq("id", id);
    if (res.error) return toast.error(res.error);
    await Promise.all([reload(), reloadWs()]);
  }

  async function setRegisterStatus(id: string, status: string) {
    const res = await supabaseBrowser().from("cash_registers").update({ status }).eq("id", id);
    if (res.error) return toast.error(res.error);
    void reload();
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows rows={3} />;
  const manageBranches = canWrite("branches.manage");
  const manageRegisters = canWrite("settings.manage");

  return (
    <div className="flex flex-col gap-3">
      {data.branches.map((b) => (
        <Card key={b.id} className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{b.name}</span>
            <Badge>{b.code}</Badge>
            {b.is_main ? <Badge tone="green">Siège</Badge> : null}
            {b.status !== "active" ? <Badge tone="red">Inactive</Badge> : null}
            {manageBranches && !b.is_main ? (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setBranchStatus(b.id, b.status === "active" ? "inactive" : "active")}>
                {b.status === "active" ? "Désactiver" : "Réactiver"}
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted">{[b.address, b.city, b.phone].filter(Boolean).join(" · ") || "Adresse non renseignée"}</p>
          <div className="flex flex-wrap items-center gap-2">
            {data.registers
              .filter((r) => r.branch_id === b.id)
              .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  disabled={!manageRegisters}
                  onClick={() => setRegisterStatus(r.id, r.status === "active" ? "inactive" : "active")}
                  title={manageRegisters ? "Activer ou désactiver" : undefined}
                >
                  <Badge tone={r.status === "active" ? "green" : "gray"}>{r.name}</Badge>
                </button>
              ))}
            {manageRegisters ? (
              <Button size="sm" variant="soft" onClick={() => addRegister(b.id)}>
                <Plus aria-hidden className="size-3.5" /> Caisse
              </Button>
            ) : null}
          </div>
        </Card>
      ))}
      {manageBranches && !adding ? (
        <Button variant="secondary" onClick={() => setAdding(true)} className="w-fit">
          <Plus aria-hidden className="size-4" /> Nouvelle succursale
        </Button>
      ) : null}
      {adding ? (
        <Card>
          <form onSubmit={addBranch} className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom">
              <Input name="name" required />
            </Field>
            <Field label="Code" hint="Court et unique, ex. GOMBE">
              <Input name="code" required maxLength={12} pattern="[A-Za-z0-9_-]+" />
            </Field>
            <Field label="Ville">
              <Input name="city" />
            </Field>
            <Field label="Téléphone">
              <Input name="phone" type="tel" />
            </Field>
            <Field label="Adresse" className="sm:col-span-2">
              <Input name="address" />
            </Field>
            <div className="flex gap-2">
              <Button type="submit">Créer</Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                Annuler
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
      <p className="text-xs text-muted">Le nombre de succursales dépend de votre formule d&apos;abonnement.</p>
    </div>
  );
}

function Support() {
  const { pharmacyId, canWrite } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { data, error, reload } = useAsync(async () => {
    return unwrap(
      await supabaseBrowser().from("support_access_grants").select("id, reason, expires_at, revoked_at, created_at").eq("pharmacy_id", pharmacyId).order("created_at", { ascending: false }).limit(20),
    );
  }, [pharmacyId]);
  const active = data?.find((g) => !g.revoked_at && new Date(g.expires_at) > new Date());

  async function grant(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    const res = await supabaseBrowser().rpc("grant_support_access", { p_pharmacy_id: pharmacyId, p_hours: Number(f.get("hours")), p_reason: String(f.get("reason")).trim() });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Accès support autorisé.");
    void reload();
  }

  async function revoke() {
    const res = await supabaseBrowser().rpc("revoke_support_access", { p_pharmacy_id: pharmacyId });
    if (res.error) return toast.error(res.error);
    toast.success("Accès support retiré.");
    void reload();
  }

  return (
    <Card className="flex flex-col gap-4 text-sm">
      <p className="text-muted">
        L&apos;équipe PharmaGest n&apos;a aucun accès à vos données commerciales. Pour une demande d&apos;assistance, vous pouvez autoriser un accès en lecture seule, limité
        dans le temps (72 h maximum) et journalisé.
      </p>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {active ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-sky-50 p-3">
          <span className="flex-1">Accès autorisé jusqu&apos;au {formatDateTime(active.expires_at)} : {active.reason}</span>
          {canWrite("settings.manage") ? (
            <Button variant="danger" size="sm" onClick={revoke}>
              Retirer l&apos;accès
            </Button>
          ) : null}
        </div>
      ) : canWrite("settings.manage") ? (
        <form onSubmit={grant} className="grid gap-3 sm:grid-cols-3 sm:items-end">
          <Field label="Durée">
            <Select name="hours" defaultValue="24">
              <option value="2">2 heures</option>
              <option value="24">24 heures</option>
              <option value="72">72 heures</option>
            </Select>
          </Field>
          <Field label="Motif">
            <Input name="reason" required minLength={5} placeholder="Ex. problème de clôture de caisse" />
          </Field>
          <Button type="submit" loading={saving}>
            Autoriser
          </Button>
        </form>
      ) : null}
      {data && data.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs text-muted">
          {data.map((g) => (
            <li key={g.id}>
              {formatDateTime(g.created_at)} · {g.reason} · {g.revoked_at ? `retiré le ${formatDateTime(g.revoked_at)}` : `expire le ${formatDateTime(g.expires_at)}`}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
