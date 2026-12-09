"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Tabs, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, label, statusLabels, todayIso } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";

type Supplier = Database["public"]["Tables"]["suppliers"]["Row"];
type Balance = { invoiced: number; paid: number; balance: number; received_value: number };

export function SuppliersView() {
  const { pharmacyId, currency, can, canWrite } = useWorkspace();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [rows, balances] = await Promise.all([
      supabase.from("suppliers").select("*").eq("pharmacy_id", pharmacyId).order("name"),
      can("purchases.view") ? supabase.rpc("supplier_balances", { p_pharmacy_id: pharmacyId }) : Promise.resolve({ data: [], error: null }),
    ]);
    return {
      rows: unwrap(rows) as Supplier[],
      balances: new Map(
        (balances.data ?? []).map((b) => [b.supplier_id, { invoiced: Number(b.invoiced), paid: Number(b.paid), balance: Number(b.balance), received_value: Number(b.received_value) }]),
      ),
    };
  }, [pharmacyId]);

  return (
    <>
      <PageHeader
        title="Fournisseurs"
        actions={
          canWrite("suppliers.manage") ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden className="size-4" /> Nouveau fournisseur
            </Button>
          ) : null
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.rows.length === 0 ? <EmptyState title="Aucun fournisseur" text="Ajoutez vos grossistes et laboratoires pour passer commande." /> : null}
      {data && data.rows.length > 0 ? (
        <ResponsiveList
          items={data.rows}
          keyOf={(s) => s.id}
          onRowClick={setEditing}
          columns={[
            { header: "Nom", cell: (s) => <span className="font-medium">{s.name}</span> },
            { header: "Contact", cell: (s) => [s.contact_name, s.phone].filter(Boolean).join(" · ") || "-" },
            { header: "Facturé", cell: (s) => formatMoney(data.balances.get(s.id)?.invoiced ?? 0, currency), align: "right" },
            { header: "Payé", cell: (s) => formatMoney(data.balances.get(s.id)?.paid ?? 0, currency), align: "right" },
            {
              header: "Reste dû",
              cell: (s) => <span className={(data.balances.get(s.id)?.balance ?? 0) > 0 ? "font-semibold text-red-700" : ""}>{formatMoney(data.balances.get(s.id)?.balance ?? 0, currency)}</span>,
              align: "right",
            },
            { header: "", cell: (s) => (s.status !== "active" ? <Badge>{label(statusLabels, s.status)}</Badge> : null) },
          ]}
          renderCard={(s) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
                <p className="text-xs text-muted">{[s.contact_name, s.phone].filter(Boolean).join(" · ") || "Sans contact"}</p>
              </div>
              {data.balances.get(s.id)?.balance ? <span className="font-semibold text-red-700">{formatMoney(data.balances.get(s.id)!.balance, currency)}</span> : null}
            </div>
          )}
        />
      ) : null}
      {editing ? (
        <SupplierDialog
          supplier={editing === "new" ? null : editing}
          balance={editing === "new" ? null : (data?.balances.get(editing.id) ?? null)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}
    </>
  );
}

const PAY_METHODS = ["Espèces", "Virement", "M-Pesa", "Airtel Money", "Orange Money", "Chèque"];

function SupplierDialog({ supplier, balance, onClose, onSaved }: { supplier: Supplier | null; balance: Balance | null; onClose: () => void; onSaved: () => void }) {
  const { pharmacyId, currency, can, canWrite } = useWorkspace();
  const toast = useToast();
  const [tab, setTab] = useState<"info" | "invoices" | "payments">("info");
  const [saving, setSaving] = useState(false);

  const { data, reload } = useAsync(async () => {
    if (!supplier || !can("purchases.view")) return null;
    const supabase = supabaseBrowser();
    const [invoices, payments] = await Promise.all([
      supabase.from("supplier_invoices").select("*").eq("supplier_id", supplier.id).order("invoice_date", { ascending: false }).limit(100),
      supabase.from("supplier_payments").select("*").eq("supplier_id", supplier.id).order("paid_at", { ascending: false }).limit(100),
    ]);
    return { invoices: unwrap(invoices), payments: unwrap(payments) };
  }, [supplier?.id]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const values = {
      name: String(f.get("name")).trim(),
      contact_name: text("contact_name"),
      phone: text("phone"),
      email: text("email"),
      address: text("address"),
      tax_id: text("tax_id"),
      notes: text("notes"),
    };
    setSaving(true);
    const supabase = supabaseBrowser();
    const res = supplier
      ? await supabase.from("suppliers").update({ ...values, status: f.get("active") === "on" ? "active" : "inactive" }).eq("id", supplier.id)
      : await supabase.from("suppliers").insert({ ...values, pharmacy_id: pharmacyId });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Fournisseur enregistré.");
    onSaved();
  }

  async function addInvoice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supplier) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    setSaving(true);
    const res = await supabaseBrowser().rpc("record_supplier_invoice", {
      p_pharmacy_id: pharmacyId,
      p_supplier_id: supplier.id,
      p_invoice_number: String(f.get("number")).trim(),
      p_invoice_date: String(f.get("date")),
      p_amount: Number(f.get("amount")),
      p_due_date: String(f.get("due") || "") || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Facture enregistrée.");
    form.reset();
    void reload();
  }

  async function addPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supplier) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    setSaving(true);
    const res = await supabaseBrowser().rpc("record_supplier_payment", {
      p_pharmacy_id: pharmacyId,
      p_supplier_id: supplier.id,
      p_amount: Number(f.get("amount")),
      p_method: String(f.get("method")),
      p_invoice_id: String(f.get("invoice") || "") || undefined,
      p_reference: String(f.get("reference") || "").trim() || undefined,
      p_paid_at: f.get("date") ? new Date(`${f.get("date")}T12:00:00`).toISOString() : undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Paiement enregistré.");
    form.reset();
    void reload();
  }

  const manage = canWrite("suppliers.manage");
  const openInvoices = data?.invoices.filter((i) => i.status === "unpaid" || i.status === "partially_paid") ?? [];

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={supplier?.name ?? "Nouveau fournisseur"}
      footer={
        tab === "info" && manage ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Fermer
            </Button>
            <Button type="submit" form="supplier-form" loading={saving}>
              Enregistrer
            </Button>
          </>
        ) : undefined
      }
    >
      {supplier && can("purchases.view") ? (
        <div className="mb-4">
          <Tabs
            value={tab}
            onChange={setTab}
            options={[
              { value: "info", label: "Fiche" },
              { value: "invoices", label: "Factures", count: data?.invoices.length },
              { value: "payments", label: "Paiements", count: data?.payments.length },
            ]}
          />
          {balance ? (
            <p className="mt-3 text-sm text-muted">
              Reçu : {formatMoney(balance.received_value, currency)} · facturé : {formatMoney(balance.invoiced, currency)} · payé : {formatMoney(balance.paid, currency)} ·{" "}
              <strong className={balance.balance > 0 ? "text-red-700" : "text-ink"}>reste dû : {formatMoney(balance.balance, currency)}</strong>
            </p>
          ) : null}
        </div>
      ) : null}

      {tab === "info" ? (
        <form id="supplier-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <fieldset disabled={!manage} className="contents">
            <Field label="Nom" className="sm:col-span-2">
              <Input name="name" defaultValue={supplier?.name} required />
            </Field>
            <Field label="Contact">
              <Input name="contact_name" defaultValue={supplier?.contact_name ?? ""} />
            </Field>
            <Field label="Téléphone">
              <Input name="phone" type="tel" defaultValue={supplier?.phone ?? ""} />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" defaultValue={supplier?.email ?? ""} />
            </Field>
            <Field label="N° fiscal / RCCM">
              <Input name="tax_id" defaultValue={supplier?.tax_id ?? ""} />
            </Field>
            <Field label="Adresse" className="sm:col-span-2">
              <Input name="address" defaultValue={supplier?.address ?? ""} />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea name="notes" defaultValue={supplier?.notes ?? ""} rows={2} />
            </Field>
            {supplier ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={supplier.status === "active"} className="size-5 accent-brand-700" /> Fournisseur actif
              </label>
            ) : null}
          </fieldset>
        </form>
      ) : null}

      {tab === "invoices" && data ? (
        <div className="flex flex-col gap-4 text-sm">
          {canWrite("purchases.manage") ? (
            <form onSubmit={addInvoice} className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-4">
              <Field label="N° facture">
                <Input name="number" required />
              </Field>
              <Field label="Date">
                <Input name="date" type="date" defaultValue={todayIso()} required />
              </Field>
              <Field label={`Montant (${currency})`}>
                <Input name="amount" type="number" min={0.01} step="0.01" required />
              </Field>
              <Field label="Échéance">
                <Input name="due" type="date" />
              </Field>
              <Button type="submit" size="sm" loading={saving} className="sm:col-span-4 sm:w-fit">
                Ajouter la facture
              </Button>
            </form>
          ) : null}
          <ul className="flex flex-col gap-2">
            {data.invoices.map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                <div className="flex-1">
                  <p className="font-medium">Facture {i.invoice_number}</p>
                  <p className="text-xs text-muted">
                    {formatDate(i.invoice_date)}
                    {i.due_date ? ` · échéance ${formatDate(i.due_date)}` : ""}
                  </p>
                </div>
                <Badge tone={i.status === "paid" ? "green" : i.status === "cancelled" ? "gray" : "amber"}>{label(statusLabels, i.status)}</Badge>
                <span className="font-semibold tabular-nums">{formatMoney(Number(i.amount), i.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tab === "payments" && data ? (
        <div className="flex flex-col gap-4 text-sm">
          {canWrite("supplier_payments.manage") ? (
            <form onSubmit={addPayment} className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-2">
              <Field label={`Montant (${currency})`}>
                <Input name="amount" type="number" min={0.01} step="0.01" required />
              </Field>
              <Field label="Mode">
                <Select name="method">
                  {PAY_METHODS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Facture concernée">
                <Select name="invoice" defaultValue="">
                  <option value="">Acompte général</option>
                  {openInvoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} ({formatMoney(Number(i.amount), i.currency)})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date">
                <Input name="date" type="date" defaultValue={todayIso()} />
              </Field>
              <Field label="Référence" className="sm:col-span-2">
                <Input name="reference" />
              </Field>
              <Button type="submit" size="sm" loading={saving} className="sm:w-fit">
                Enregistrer le paiement
              </Button>
            </form>
          ) : null}
          <ul className="flex flex-col gap-2">
            {data.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                <div className="flex-1">
                  <p className="font-medium">{p.method}</p>
                  <p className="text-xs text-muted">
                    {formatDate(p.paid_at)}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{formatMoney(Number(p.amount), p.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Modal>
  );
}
