"use client";

import { useState } from "react";
import { Download, Printer, RotateCcw, Ban } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime, formatMoney, label, statusLabels, todayIso } from "@/lib/format";
import { exportRows } from "@/lib/export";
import { ReceiptModal, type ReceiptData } from "../receipt";

type Sale = {
  id: string;
  number: string;
  sold_at: string;
  status: string;
  total: number;
  currency: string;
  sold_by: string;
  branch_id: string;
  customer_id: string | null;
  customers: { name: string } | null;
};

const PAGE = 50;
const statusTone = (s: string) => (s === "completed" ? "green" : s === "voided" ? "red" : "amber");

export function SalesHistory() {
  const { pharmacyId, branchId } = useWorkspace();
  const [from, setFrom] = useState(todayIso(-7));
  const [to, setTo] = useState(todayIso());
  const [status, setStatus] = useState("");
  const [number, setNumber] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Sale | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    let req = supabase
      .from("sales")
      .select("id, number, sold_at, status, total, currency, sold_by, branch_id, customer_id, customers(name)", { count: "exact" })
      .eq("pharmacy_id", pharmacyId)
      .gte("sold_at", `${from}T00:00:00`)
      .lte("sold_at", `${to}T23:59:59.999`)
      .order("sold_at", { ascending: false })
      .range(0, limit - 1);
    if (branchId) req = req.eq("branch_id", branchId);
    if (status) req = req.eq("status", status);
    if (number.trim()) req = req.ilike("number", `%${number.trim().replace(/[%,()]/g, "")}%`);
    const res = await req;
    const rows = unwrap(res) as unknown as Sale[];
    const ids = [...new Set(rows.map((r) => r.sold_by))];
    const profiles = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
    const names = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email || "-"]));
    return { rows, count: res.count ?? 0, names };
  }, [pharmacyId, branchId, from, to, status, number, limit]);

  const totals = data?.rows.filter((r) => r.status !== "voided").reduce((s, r) => s + Number(r.total), 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Historique des ventes"
        description={data ? `${data.count} vente(s) · ${formatMoney(totals, data.rows[0]?.currency ?? "USD")} affichés (hors annulées)` : undefined}
        actions={
          data?.rows.length ? (
            <Button
              variant="secondary"
              onClick={() =>
                exportRows(
                  "csv",
                  data.rows,
                  [
                    { header: "Numéro", value: (r) => r.number },
                    { header: "Date", value: (r) => formatDateTime(r.sold_at) },
                    { header: "Statut", value: (r) => label(statusLabels, r.status) },
                    { header: "Client", value: (r) => r.customers?.name },
                    { header: "Vendeur", value: (r) => data.names.get(r.sold_by) },
                    { header: "Total", value: (r) => Number(r.total) },
                    { header: "Devise", value: (r) => r.currency },
                  ],
                  "ventes",
                )
              }
            >
              <Download aria-hidden className="size-4" /> CSV
            </Button>
          ) : null
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Du">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Au">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Statut">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous</option>
            <option value="completed">Terminées</option>
            <option value="partially_refunded">Retour partiel</option>
            <option value="refunded">Remboursées</option>
            <option value="voided">Annulées</option>
          </Select>
        </Field>
        <Field label="Numéro">
          <Input type="search" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="V-…" />
        </Field>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.rows.length === 0 ? <EmptyState title="Aucune vente" text="Aucune vente sur cette période." /> : null}
      {data && data.rows.length > 0 ? (
        <>
          <ResponsiveList
            items={data.rows}
            keyOf={(s) => s.id}
            onRowClick={setSelected}
            columns={[
              { header: "Numéro", cell: (s) => <span className="font-medium">{s.number}</span> },
              { header: "Date", cell: (s) => formatDateTime(s.sold_at) },
              { header: "Client", cell: (s) => s.customers?.name ?? "-" },
              { header: "Vendeur", cell: (s) => data.names.get(s.sold_by) ?? "-" },
              { header: "Statut", cell: (s) => <Badge tone={statusTone(s.status)}>{label(statusLabels, s.status)}</Badge> },
              { header: "Total", cell: (s) => formatMoney(Number(s.total), s.currency), align: "right" },
            ]}
            renderCard={(s) => (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.number}</p>
                  <p className="text-xs text-muted">
                    {formatDateTime(s.sold_at)} · {data.names.get(s.sold_by) ?? "-"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums">{formatMoney(Number(s.total), s.currency)}</p>
                  {s.status !== "completed" ? <Badge tone={statusTone(s.status)}>{label(statusLabels, s.status)}</Badge> : null}
                </div>
              </div>
            )}
          />
          {data.count > data.rows.length ? (
            <Button variant="secondary" loading={loading} onClick={() => setLimit((l) => l + PAGE)}>
              Afficher plus
            </Button>
          ) : null}
        </>
      ) : null}
      {selected ? (
        <SaleDetail
          sale={selected}
          seller={data?.names.get(selected.sold_by) ?? null}
          onClose={() => setSelected(null)}
          onChanged={() => {
            setSelected(null);
            void reload();
          }}
        />
      ) : null}
    </>
  );
}

type Item = {
  id: string;
  quantity: number;
  unit_name: string;
  unit_price: number;
  unit_factor: number;
  discount_amount: number;
  line_total: number;
  base_quantity: number;
  returned_base_quantity: number;
  products: { name: string; base_unit: string } | null;
};
type Payment = { id: string; amount: number; currency: string; direction: string; reference: string | null; payment_methods: { name: string; kind: string } | null };

function SaleDetail({ sale, seller, onClose, onChanged }: { sale: Sale; seller: string | null; onClose: () => void; onChanged: () => void }) {
  const { pharmacyId, canWrite, ws } = useWorkspace();
  const toast = useToast();
  const [mode, setMode] = useState<"view" | "void" | "return">("view");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [saving, setSaving] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<string, number>>({});

  const { data, error, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [items, payments, methods, voidInfo] = await Promise.all([
      supabase
        .from("sale_items")
        .select("id, quantity, unit_name, unit_price, unit_factor, discount_amount, line_total, base_quantity, returned_base_quantity, products(name, base_unit)")
        .eq("sale_id", sale.id),
      supabase.from("payments").select("id, amount, currency, direction, reference, payment_methods(name, kind)").eq("sale_id", sale.id).order("created_at"),
      supabase.from("payment_methods").select("id, name, kind, currency").eq("pharmacy_id", pharmacyId).eq("is_active", true).neq("kind", "customer_credit").order("sort_order"),
      supabase.from("sales").select("void_reason, voided_at, notes").eq("id", sale.id).single(),
    ]);
    return {
      items: unwrap(items) as unknown as Item[],
      payments: unwrap(payments) as unknown as Payment[],
      methods: methods.data ?? [],
      info: voidInfo.data,
    };
  }, [sale.id, pharmacyId]);

  function showReceipt() {
    if (!data) return;
    setReceipt({
      number: sale.number,
      date: sale.sold_at,
      currency: sale.currency,
      total: Number(sale.total),
      lines: data.items.map((i) => ({
        name: i.products?.name ?? "",
        quantity: i.quantity,
        unit: i.unit_name,
        unit_price: Number(i.unit_price),
        discount: Number(i.discount_amount),
        total: Number(i.line_total),
      })),
      payments: data.payments
        .filter((p) => p.direction === "in" && p.reference !== "Monnaie rendue")
        .map((p) => ({ label: p.payment_methods?.name ?? "Paiement", amount: Number(p.amount), currency: p.currency })),
      change: (() => {
        const c = data.payments.find((p) => p.direction === "out" && p.reference === "Monnaie rendue");
        return c ? { amount: Number(c.amount), currency: c.currency } : null;
      })(),
      seller,
      customer: sale.customers?.name ?? null,
      status: sale.status,
    });
  }

  async function submitVoid(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason")).trim();
    setSaving(true);
    const res = await supabaseBrowser().rpc("void_sale", { p_sale_id: sale.id, p_reason: reason });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(`Vente ${sale.number} annulée : stock et paiements inversés.`);
    onChanged();
  }

  async function submitReturn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const items = Object.entries(returnQty)
      .filter(([, q]) => q > 0)
      .map(([sale_item_id, quantity]) => ({ sale_item_id, quantity }));
    if (!items.length) return toast.error("Indiquez au moins une quantité à retourner.");
    setSaving(true);
    const res = await supabaseBrowser().rpc("return_sale", {
      p_sale_id: sale.id,
      p_client_request_id: crypto.randomUUID(),
      p_items: items,
      p_reason: String(f.get("reason")).trim(),
      p_refund_method_id: String(f.get("method")),
      p_restock: f.get("restock") === "on",
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    const r = res.data as { total?: number };
    toast.success(`Retour enregistré : ${formatMoney(Number(r.total ?? 0), sale.currency)} remboursé.`);
    onChanged();
  }

  const canVoid = sale.status === "completed" && canWrite("sales.void");
  const canReturn = ["completed", "partially_refunded"].includes(sale.status) && canWrite("sales.refund");

  return (
    <>
      <Modal
        open
        wide
        onClose={onClose}
        title={`Vente ${sale.number}`}
        footer={
          mode === "view" ? (
            <>
              {canVoid ? (
                <Button variant="ghost" onClick={() => setMode("void")} className="text-red-700 sm:mr-auto">
                  <Ban aria-hidden className="size-4" /> Annuler la vente
                </Button>
              ) : null}
              {canReturn ? (
                <Button variant="secondary" onClick={() => setMode("return")}>
                  <RotateCcw aria-hidden className="size-4" /> Retour produit
                </Button>
              ) : null}
              <Button variant="secondary" onClick={showReceipt} disabled={!data}>
                <Printer aria-hidden className="size-4" /> Ticket
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setMode("view")}>
                Retour
              </Button>
              <Button type="submit" form="sale-action" variant={mode === "void" ? "danger" : "primary"} loading={saving}>
                {mode === "void" ? "Confirmer l'annulation" : "Enregistrer le retour"}
              </Button>
            </>
          )
        }
      >
        {error ? <ErrorBox message={error} onRetry={reload} /> : null}
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={statusTone(sale.status)}>{label(statusLabels, sale.status)}</Badge>
          <span className="text-muted">
            {formatDateTime(sale.sold_at)} · {seller ?? "-"}
            {sale.customers?.name ? ` · ${sale.customers.name}` : ""}
            {ws.branches.length > 1 ? ` · ${ws.branches.find((b) => b.id === sale.branch_id)?.name ?? ""}` : ""}
          </span>
        </div>
        {data?.info?.void_reason ? <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Motif d&apos;annulation : {data.info.void_reason}</p> : null}

        {mode === "void" ? (
          <form id="sale-action" onSubmit={submitVoid} className="flex flex-col gap-3">
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              L&apos;annulation remet les produits dans leurs lots d&apos;origine et inverse tous les paiements dans votre caisse ouverte. Elle est tracée et ne peut pas être
              défaite.
            </p>
            <Field label="Motif (obligatoire)">
              <Textarea name="reason" required minLength={3} />
            </Field>
          </form>
        ) : null}

        {mode === "return" && data ? (
          <form id="sale-action" onSubmit={submitReturn} className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {data.items.map((i) => {
                const left = Math.floor((i.base_quantity - i.returned_base_quantity) / i.unit_factor);
                return (
                  <li key={i.id} className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm">
                    <div className="flex-1">
                      <p className="font-medium">{i.products?.name}</p>
                      <p className="text-xs text-muted">
                        {i.quantity} {i.unit_name} vendus · {left} retournable(s)
                      </p>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      max={left}
                      step={1}
                      disabled={left <= 0}
                      value={returnQty[i.id] ?? ""}
                      onChange={(e) => setReturnQty((m) => ({ ...m, [i.id]: Math.min(left, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))}
                      className="w-20"
                      aria-label={`Quantité retournée de ${i.products?.name}`}
                    />
                  </li>
                );
              })}
            </ul>
            <Field label="Remboursement par">
              <Select name="method" required>
                {data.methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="restock" defaultChecked className="size-5 accent-brand-700" /> Remettre en stock (produit intact, dans son lot d&apos;origine)
            </label>
            <Field label="Motif (obligatoire)">
              <Textarea name="reason" required minLength={3} rows={2} />
            </Field>
          </form>
        ) : null}

        {mode === "view" && data ? (
          <div className="flex flex-col gap-4 text-sm">
            <ul className="divide-y divide-line rounded-xl border border-line">
              {data.items.map((i) => (
                <li key={i.id} className="flex items-start gap-3 p-3">
                  <div className="flex-1">
                    <p className="font-medium">{i.products?.name}</p>
                    <p className="text-xs text-muted">
                      {i.quantity} {i.unit_name} × {formatMoney(Number(i.unit_price), sale.currency)}
                      {Number(i.discount_amount) > 0 ? ` · remise ${formatMoney(Number(i.discount_amount), sale.currency)}` : ""}
                      {i.returned_base_quantity > 0 ? ` · ${i.returned_base_quantity} ${i.products?.base_unit} retourné(s)` : ""}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatMoney(Number(i.line_total), sale.currency)}</span>
                </li>
              ))}
              <li className="flex justify-between p-3 font-bold">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(Number(sale.total), sale.currency)}</span>
              </li>
            </ul>
            <div>
              <h3 className="mb-2 font-semibold">Paiements</h3>
              <ul className="flex flex-col gap-1">
                {data.payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span className="text-muted">
                      {p.direction === "out" ? "Sortie · " : ""}
                      {p.payment_methods?.name}
                      {p.reference ? ` (${p.reference})` : ""}
                    </span>
                    <span className={`tabular-nums ${p.direction === "out" ? "text-red-700" : ""}`}>
                      {p.direction === "out" ? "-" : ""}
                      {formatMoney(Number(p.amount), p.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </Modal>
      <ReceiptModal receipt={receipt} title="Ticket" closeLabel="Fermer" onClose={() => setReceipt(null)} />
    </>
  );
}
