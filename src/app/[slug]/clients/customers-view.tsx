"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime, formatMoney, label, statusLabels } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";

type Customer = Database["public"]["Tables"]["customers"]["Row"];

export function CustomersView() {
  const { pharmacyId, currency, canWrite } = useWorkspace();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const q = useDebounced(query.replace(/[,()*%\\]/g, " ").trim());

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    let req = supabase.from("customers").select("*").eq("pharmacy_id", pharmacyId).order("name").limit(300);
    if (q) req = req.or(`name.ilike.%${q}%,phone.ilike.%${q}%`);
    const [rows, balances] = await Promise.all([req, supabase.rpc("customer_balances", { p_pharmacy_id: pharmacyId })]);
    return {
      rows: unwrap(rows) as Customer[],
      balances: new Map((balances.data ?? []).map((b) => [b.customer_id, Number(b.balance)])),
    };
  }, [pharmacyId, q]);

  return (
    <>
      <PageHeader
        title="Clients"
        description="Suivi des clients réguliers et des ventes à crédit."
        actions={
          canWrite("customers.manage") ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden className="size-4" /> Nouveau client
            </Button>
          ) : null
        }
      />
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom ou téléphone" className="pl-9" aria-label="Rechercher un client" />
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.rows.length === 0 ? <EmptyState title="Aucun client" /> : null}
      {data && data.rows.length > 0 ? (
        <ResponsiveList
          items={data.rows}
          keyOf={(c) => c.id}
          onRowClick={setEditing}
          columns={[
            { header: "Nom", cell: (c) => <span className="font-medium">{c.name}</span> },
            { header: "Téléphone", cell: (c) => c.phone ?? "-" },
            { header: "Plafond crédit", cell: (c) => formatMoney(Number(c.credit_limit), currency), align: "right" },
            { header: "Solde dû", cell: (c) => <Balance value={data.balances.get(c.id) ?? 0} currency={currency} />, align: "right" },
            { header: "", cell: (c) => (c.status !== "active" ? <Badge>{label(statusLabels, c.status)}</Badge> : null) },
          ]}
          renderCard={(c) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-xs text-muted">{c.phone ?? "Sans téléphone"}</p>
              </div>
              <Balance value={data.balances.get(c.id) ?? 0} currency={currency} />
            </div>
          )}
        />
      ) : null}
      {editing ? (
        <CustomerDialog
          customer={editing === "new" ? null : editing}
          balance={editing === "new" ? 0 : (data?.balances.get(editing.id) ?? 0)}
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

function Balance({ value, currency }: { value: number; currency: string }) {
  return <span className={`font-semibold tabular-nums ${value > 0 ? "text-red-700" : "text-muted"}`}>{formatMoney(value, currency)}</span>;
}

function CustomerDialog({ customer, balance, onClose, onSaved }: { customer: Customer | null; balance: number; onClose: () => void; onSaved: () => void }) {
  const { pharmacyId, currency, ws, canWrite } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const manage = canWrite("customers.manage");

  const { data } = useAsync(async () => {
    if (!customer) return null;
    const supabase = supabaseBrowser();
    const [sales, payments, methods] = await Promise.all([
      supabase.from("sales").select("id, number, sold_at, total, status").eq("customer_id", customer.id).order("sold_at", { ascending: false }).limit(20),
      supabase.from("customer_payments").select("id, amount, currency, created_at, reference").eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(20),
      supabase.from("payment_methods").select("id, name, kind, currency").eq("pharmacy_id", pharmacyId).eq("is_active", true).neq("kind", "customer_credit").order("sort_order"),
    ]);
    return { sales: sales.data ?? [], payments: payments.data ?? [], methods: methods.data ?? [] };
  }, [customer?.id, pharmacyId]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const values = { name: String(f.get("name")).trim(), phone: text("phone"), email: text("email"), address: text("address"), notes: text("notes") };
    setSaving(true);
    const supabase = supabaseBrowser();
    let id = customer?.id;
    if (customer) {
      const res = await supabase.from("customers").update(values).eq("id", customer.id);
      if (res.error) {
        setSaving(false);
        return toast.error(res.error);
      }
    } else {
      const res = await supabase.from("customers").insert({ ...values, pharmacy_id: pharmacyId }).select("id").single();
      if (res.error) {
        setSaving(false);
        return toast.error(res.error);
      }
      id = res.data.id;
    }
    const limit = Number(f.get("credit_limit") ?? 0);
    if (id && limit !== Number(customer?.credit_limit ?? 0)) {
      const res = await supabase.rpc("set_customer_credit_limit", { p_customer_id: id, p_limit: limit });
      if (res.error) toast.error(res.error);
    }
    setSaving(false);
    toast.success("Client enregistré.");
    onSaved();
  }

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!customer) return;
    const f = new FormData(e.currentTarget);
    const method = data?.methods.find((m) => m.id === f.get("method"));
    setSaving(true);
    const res = await supabaseBrowser().rpc("record_customer_payment", {
      p_customer_id: customer.id,
      p_method_id: String(f.get("method")),
      p_amount: Number(f.get("amount")),
      p_currency: method?.currency ?? String(f.get("currency") ?? currency),
      p_reference: String(f.get("reference") ?? "").trim() || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Règlement enregistré.");
    onSaved();
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={customer ? customer.name : "Nouveau client"}
      footer={
        manage ? (
          <>
            {customer && balance > 0 && !paying ? (
              <Button variant="soft" onClick={() => setPaying(true)} className="sm:mr-auto">
                Enregistrer un règlement
              </Button>
            ) : null}
            <Button variant="secondary" onClick={onClose}>
              Fermer
            </Button>
            <Button type="submit" form={paying ? "pay-form" : "customer-form"} loading={saving}>
              {paying ? "Encaisser le règlement" : "Enregistrer"}
            </Button>
          </>
        ) : undefined
      }
    >
      {paying && customer ? (
        <form id="pay-form" onSubmit={pay} className="grid gap-4 sm:grid-cols-2">
          <p className="rounded-xl bg-canvas p-3 text-sm sm:col-span-2">
            Solde dû : <strong>{formatMoney(balance, currency)}</strong>. Un règlement en espèces entre dans votre caisse ouverte.
          </p>
          <Field label="Mode de paiement">
            <Select name="method" required>
              {data?.methods.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Devise (si le mode n'en impose pas)">
            <Select name="currency" defaultValue={currency}>
              {[currency, ...(ws.pharmacy.secondary_currency ? [ws.pharmacy.secondary_currency] : [])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Montant">
            <Input name="amount" type="number" min={0.01} step="0.01" inputMode="decimal" required />
          </Field>
          <Field label="Référence">
            <Input name="reference" />
          </Field>
          <Button variant="ghost" onClick={() => setPaying(false)} className="sm:col-span-2">
            Retour à la fiche
          </Button>
        </form>
      ) : (
        <form id="customer-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <fieldset disabled={!manage} className="contents">
            <Field label="Nom" className="sm:col-span-2">
              <Input name="name" defaultValue={customer?.name} required />
            </Field>
            <Field label="Téléphone">
              <Input name="phone" type="tel" inputMode="tel" defaultValue={customer?.phone ?? ""} />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" defaultValue={customer?.email ?? ""} />
            </Field>
            <Field label="Adresse" className="sm:col-span-2">
              <Input name="address" defaultValue={customer?.address ?? ""} />
            </Field>
            <Field label={`Plafond de crédit (${currency})`} hint={ws.pharmacy.settings?.allow_customer_credit ? "0 = pas de crédit" : "Le crédit client est désactivé dans les paramètres"}>
              <Input name="credit_limit" type="number" min={0} step="0.01" defaultValue={customer?.credit_limit ?? 0} />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea name="notes" defaultValue={customer?.notes ?? ""} rows={2} />
            </Field>
          </fieldset>
        </form>
      )}
      {customer && data && !paying ? (
        <div className="mt-6 grid gap-4 border-t border-line pt-4 text-sm sm:grid-cols-2">
          <div>
            <h3 className="mb-2 font-semibold">Dernières ventes</h3>
            {data.sales.length === 0 ? <p className="text-muted">Aucune vente.</p> : null}
            <ul className="flex flex-col gap-1">
              {data.sales.map((s) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <span className="text-muted">
                    {s.number} · {formatDateTime(s.sold_at)}
                  </span>
                  <span className={s.status === "voided" ? "line-through" : ""}>{formatMoney(Number(s.total), currency)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Règlements</h3>
            {data.payments.length === 0 ? <p className="text-muted">Aucun règlement.</p> : null}
            <ul className="flex flex-col gap-1">
              {data.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span className="text-muted">{formatDateTime(p.created_at)}</span>
                  <span>{formatMoney(Number(p.amount), p.currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
