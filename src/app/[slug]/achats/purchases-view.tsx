"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Tabs, Textarea } from "@/components/ui";
import { ProductPicker, type PickedProduct } from "@/components/product-picker";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, label, statusLabels } from "@/lib/format";

type Order = {
  id: string;
  number: string;
  status: string;
  order_date: string;
  expected_date: string | null;
  total_amount: number;
  currency: string;
  branch_id: string;
  notes: string | null;
  suppliers: { name: string } | null;
};

const EMPTY_LINE = { quantity: "", batch_number: "", expires_on: "", unit_cost: "" };
const tone = (s: string) => (s === "received" ? "green" : s === "cancelled" ? "gray" : s === "draft" ? "blue" : "amber");

export function PurchasesView() {
  const { pharmacyId, branchId, canWrite } = useWorkspace();
  const [status, setStatus] = useState("open");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Order | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    let req = supabaseBrowser()
      .from("purchase_orders")
      .select("id, number, status, order_date, expected_date, total_amount, currency, branch_id, notes, suppliers(name)")
      .eq("pharmacy_id", pharmacyId)
      .order("order_date", { ascending: false })
      .limit(100);
    if (branchId) req = req.eq("branch_id", branchId);
    if (status === "open") req = req.in("status", ["draft", "ordered", "partially_received"]);
    else if (status) req = req.eq("status", status);
    return unwrap(await req) as unknown as Order[];
  }, [pharmacyId, branchId, status]);

  return (
    <>
      <PageHeader
        title="Commandes fournisseurs"
        description="La réception d'une commande crée les lots en stock avec leur date de péremption."
        actions={
          canWrite("purchases.manage") ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" /> Nouvelle commande
            </Button>
          ) : null
        }
      />
      <Tabs
        value={status}
        onChange={setStatus}
        options={[
          { value: "open", label: "En cours" },
          { value: "received", label: "Reçues" },
          { value: "cancelled", label: "Annulées" },
          { value: "", label: "Toutes" },
        ]}
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucune commande" /> : null}
      {data && data.length > 0 ? (
        <ResponsiveList
          items={data}
          keyOf={(o) => o.id}
          onRowClick={setSelected}
          columns={[
            { header: "Numéro", cell: (o) => <span className="font-medium">{o.number}</span> },
            { header: "Fournisseur", cell: (o) => o.suppliers?.name },
            { header: "Date", cell: (o) => formatDate(o.order_date) },
            { header: "Livraison prévue", cell: (o) => formatDate(o.expected_date) },
            { header: "Statut", cell: (o) => <Badge tone={tone(o.status)}>{label(statusLabels, o.status)}</Badge> },
            { header: "Montant", cell: (o) => formatMoney(Number(o.total_amount), o.currency), align: "right" },
          ]}
          renderCard={(o) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {o.number} · {o.suppliers?.name}
                </p>
                <p className="text-xs text-muted">{formatDate(o.order_date)}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{formatMoney(Number(o.total_amount), o.currency)}</p>
                <Badge tone={tone(o.status)}>{label(statusLabels, o.status)}</Badge>
              </div>
            </div>
          )}
        />
      ) : null}
      {creating ? (
        <NewOrder
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            void reload();
          }}
        />
      ) : null}
      {selected ? (
        <OrderDetail
          order={selected}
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

function NewOrder({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { pharmacyId, branchId, currency } = useWorkspace();
  const toast = useToast();
  const [items, setItems] = useState<{ product: PickedProduct; quantity: number; unit_cost: number }[]>([]);
  const [saving, setSaving] = useState(false);
  const { data: suppliers } = useAsync(async () => {
    return unwrap(await supabaseBrowser().from("suppliers").select("id, name").eq("pharmacy_id", pharmacyId).eq("status", "active").order("name"));
  }, [pharmacyId]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>, submit: boolean) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    const res = await supabaseBrowser().rpc("create_purchase_order", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId,
      p_supplier_id: String(f.get("supplier")),
      p_items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity, unit_cost: i.unit_cost })),
      p_expected_date: String(f.get("expected") || "") || undefined,
      p_notes: String(f.get("notes") || "").trim() || undefined,
      p_submit: submit,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(submit ? "Commande passée." : "Brouillon enregistré.");
    onDone();
  }

  const total = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
  const valid = items.length > 0 && items.every((i) => i.quantity > 0 && i.unit_cost >= 0) && (suppliers?.length ?? 0) > 0;
  const submitMode = useRef(true);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Nouvelle commande"
      footer={
        <>
          <Button variant="secondary" type="submit" form="po-form" onClick={() => (submitMode.current = false)} disabled={!valid || saving}>
            Enregistrer en brouillon
          </Button>
          <Button type="submit" form="po-form" onClick={() => (submitMode.current = true)} disabled={!valid} loading={saving}>
            Passer la commande
          </Button>
        </>
      }
    >
      <form id="po-form" onSubmit={(e) => onSubmit(e, submitMode.current)} className="flex flex-col gap-4">
        {suppliers && suppliers.length === 0 ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Créez d&apos;abord un fournisseur.</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fournisseur">
            <Select name="supplier" required>
              {suppliers?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Livraison prévue">
            <Input name="expected" type="date" />
          </Field>
        </div>
        <ProductPicker
          onPick={(p) => setItems((list) => (list.some((i) => i.product.id === p.id) ? list : [...list, { product: p, quantity: 1, unit_cost: 0 }]))}
        />
        <ul className="flex flex-col gap-2">
          {items.map((i, idx) => (
            <li key={i.product.id} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-[1fr_6rem_8rem_auto] sm:items-center">
              <span className="font-medium">{i.product.name}</span>
              <Button variant="ghost" size="sm" aria-label="Retirer" className="sm:order-last" onClick={() => setItems((l) => l.filter((_, j) => j !== idx))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
              <label className="flex flex-col text-xs text-muted">
                Qté ({i.product.base_unit})
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={i.quantity || ""}
                  onChange={(e) => setItems((l) => l.map((x, j) => (j === idx ? { ...x, quantity: Number(e.target.value) } : x)))}
                />
              </label>
              <label className="flex flex-col text-xs text-muted">
                Coût unitaire ({currency})
                <Input
                  type="number"
                  min={0}
                  step="0.0001"
                  value={i.unit_cost || ""}
                  onChange={(e) => setItems((l) => l.map((x, j) => (j === idx ? { ...x, unit_cost: Number(e.target.value) } : x)))}
                />
              </label>
            </li>
          ))}
        </ul>
        {items.length ? <p className="text-right font-semibold">Total estimé : {formatMoney(total, currency)}</p> : null}
        <Field label="Notes">
          <Textarea name="notes" rows={2} />
        </Field>
      </form>
    </Modal>
  );
}

type PoItem = { id: string; quantity_ordered: number; quantity_received: number; unit_cost: number; products: { name: string; base_unit: string } | null };

function OrderDetail({ order, onClose, onChanged }: { order: Order; onClose: () => void; onChanged: () => void }) {
  const { canWrite } = useWorkspace();
  const toast = useToast();
  const [receiving, setReceiving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lines, setLines] = useState<Record<string, { quantity: string; batch_number: string; expires_on: string; unit_cost: string }>>({});

  const { data, error, reload } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("purchase_items")
      .select("id, quantity_ordered, quantity_received, unit_cost, products(name, base_unit)")
      .eq("purchase_order_id", order.id);
    return unwrap(res) as unknown as PoItem[];
  }, [order.id]);

  async function setStatus(status: "ordered" | "cancelled") {
    if (status === "cancelled" && !confirm(`Annuler la commande ${order.number} ?`)) return;
    setSaving(true);
    const res = await supabaseBrowser().rpc("set_purchase_order_status", { p_purchase_order_id: order.id, p_status: status });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(status === "ordered" ? "Commande passée." : "Commande annulée.");
    onChanged();
  }

  async function receive(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const payload = (data ?? [])
      .map((i) => ({ item: i, l: lines[i.id] }))
      .filter(({ l }) => l && Number(l.quantity) > 0)
      .map(({ item, l }) => ({
        purchase_item_id: item.id,
        quantity: Number(l.quantity),
        batch_number: l.batch_number.trim(),
        expires_on: l.expires_on,
        unit_cost: l.unit_cost === "" ? Number(item.unit_cost) : Number(l.unit_cost),
      }));
    if (!payload.length) return toast.error("Indiquez les quantités reçues.");
    if (payload.some((p) => !p.batch_number || !p.expires_on)) return toast.error("Chaque ligne reçue doit avoir un numéro de lot et une date de péremption.");
    setSaving(true);
    const res = await supabaseBrowser().rpc("receive_purchase", {
      p_purchase_order_id: order.id,
      p_lines: payload,
      p_notes: String(f.get("notes") || "").trim() || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Réception enregistrée : lots ajoutés au stock.");
    onChanged();
  }

  const setLine = (id: string, patch: Partial<{ quantity: string; batch_number: string; expires_on: string; unit_cost: string }>) =>
    setLines((m) => ({ ...m, [id]: { ...EMPTY_LINE, ...m[id], ...patch } }));

  const manage = canWrite("purchases.manage");
  const receivable = ["ordered", "partially_received"].includes(order.status);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Commande ${order.number}`}
      footer={
        manage ? (
          receiving ? (
            <>
              <Button variant="secondary" onClick={() => setReceiving(false)}>
                Retour
              </Button>
              <Button type="submit" form="receive-po" loading={saving}>
                Valider la réception
              </Button>
            </>
          ) : (
            <>
              {["draft", "ordered"].includes(order.status) ? (
                <Button variant="ghost" onClick={() => setStatus("cancelled")} disabled={saving} className="text-red-700 sm:mr-auto">
                  Annuler la commande
                </Button>
              ) : null}
              {order.status === "draft" ? (
                <Button onClick={() => setStatus("ordered")} loading={saving}>
                  Passer la commande
                </Button>
              ) : null}
              {receivable ? <Button onClick={() => setReceiving(true)}>Réceptionner</Button> : null}
            </>
          )
        ) : undefined
      }
    >
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      <p className="mb-3 text-sm text-muted">
        {order.suppliers?.name} · commandé le {formatDate(order.order_date)} · <Badge tone={tone(order.status)}>{label(statusLabels, order.status)}</Badge>
      </p>
      {order.notes ? <p className="mb-3 text-sm">{order.notes}</p> : null}
      {receiving ? (
        <form id="receive-po" onSubmit={receive} className="flex flex-col gap-3">
          {data
            ?.filter((i) => i.quantity_received < i.quantity_ordered)
            .map((i) => (
              <fieldset key={i.id} className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-4">
                <legend className="px-1 font-medium">
                  {i.products?.name} · reste {i.quantity_ordered - i.quantity_received} {i.products?.base_unit}
                </legend>
                <Field label="Qté reçue">
                  <Input
                    type="number"
                    min={0}
                    max={i.quantity_ordered - i.quantity_received}
                    step={1}
                    value={lines[i.id]?.quantity ?? ""}
                    onChange={(e) => setLine(i.id, { quantity: e.target.value })}
                  />
                </Field>
                <Field label="N° de lot">
                  <Input value={lines[i.id]?.batch_number ?? ""} onChange={(e) => setLine(i.id, { batch_number: e.target.value })} />
                </Field>
                <Field label="Péremption">
                  <Input type="date" value={lines[i.id]?.expires_on ?? ""} onChange={(e) => setLine(i.id, { expires_on: e.target.value })} />
                </Field>
                <Field label="Coût unitaire">
                  <Input
                    type="number"
                    min={0}
                    step="0.0001"
                    placeholder={String(i.unit_cost)}
                    value={lines[i.id]?.unit_cost ?? ""}
                    onChange={(e) => setLine(i.id, { unit_cost: e.target.value })}
                  />
                </Field>
              </fieldset>
            ))}
          <Field label="Notes de réception">
            <Textarea name="notes" rows={2} />
          </Field>
        </form>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line text-sm">
          {data?.map((i) => (
            <li key={i.id} className="flex items-center gap-3 p-3">
              <div className="flex-1">
                <p className="font-medium">{i.products?.name}</p>
                <p className="text-xs text-muted">
                  {i.quantity_received}/{i.quantity_ordered} {i.products?.base_unit} reçu(s) · {formatMoney(Number(i.unit_cost), order.currency)} l&apos;unité
                </p>
              </div>
              <span className="font-semibold tabular-nums">{formatMoney(Number(i.unit_cost) * i.quantity_ordered, order.currency)}</span>
            </li>
          ))}
          <li className="flex justify-between p-3 font-bold">
            <span>Total</span>
            <span>{formatMoney(Number(order.total_amount), order.currency)}</span>
          </li>
        </ul>
      )}
    </Modal>
  );
}
