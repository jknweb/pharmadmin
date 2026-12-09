"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, PackagePlus, Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Tabs, Textarea } from "@/components/ui";
import { ProductPicker, type PickedProduct } from "@/components/product-picker";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced, unwrap } from "@/lib/hooks/use-async";
import { daysUntil, formatDate, formatMoney, formatNumber, label, statusLabels } from "@/lib/format";
import { exportRows } from "@/lib/export";
import type { Database } from "@/lib/supabase/database.types";

type Level = Database["public"]["Functions"]["stock_levels"]["Returns"][number];
type Filter = "all" | "low" | "out" | "expiring" | "expired";
const FILTERS: Filter[] = ["all", "low", "out", "expiring", "expired"];
const PAGE = 50;

export function StockView() {
  const { pharmacyId, branchId, currency, can, canWrite } = useWorkspace();
  const params = useSearchParams();
  const initialFilter = FILTERS.includes(params.get("filtre") as Filter) ? (params.get("filtre") as Filter) : "all";
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [receiving, setReceiving] = useState(params.get("action") === "entree" && canWrite("stock.receive"));
  const [selected, setSelected] = useState<Level | null>(null);
  const q = useDebounced(query.trim());

  const { data, error, loading, reload } = useAsync(async () => {
    const res = await supabaseBrowser().rpc("stock_levels", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId || undefined,
      p_query: q || undefined,
      p_filter: filter,
      p_limit: limit,
      p_offset: 0,
    });
    return unwrap(res);
  }, [pharmacyId, branchId, q, filter, limit]);

  const total = Number(data?.[0]?.total_count ?? 0);
  const showCosts = can("products.view_costs");

  async function exportAll(format: "csv" | "xls") {
    const res = await supabaseBrowser().rpc("stock_levels", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId || undefined,
      p_filter: filter,
      p_limit: 500,
    });
    if (res.error) return;
    exportRows(
      format,
      res.data,
      [
        { header: "Produit", value: (r) => r.name },
        { header: "DCI", value: (r) => r.generic_name },
        { header: "Unité", value: (r) => r.base_unit },
        { header: "Vendable", value: (r) => r.sellable },
        { header: "Périmé", value: (r) => r.expired },
        { header: "Quarantaine", value: (r) => r.quarantined },
        { header: "Stock min.", value: (r) => r.min_stock },
        { header: "Prochaine péremption", value: (r) => r.next_expiry },
        ...(showCosts ? [{ header: `Valeur (${currency})`, value: (r: Level) => Number(r.cost_value ?? 0) }] : []),
      ],
      "stock",
    );
  }

  return (
    <>
      <PageHeader
        title="Stocks et lots"
        description={data ? `${formatNumber(total)} produit(s)` : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={() => exportAll("csv")}>
              <Download aria-hidden className="size-4" /> CSV
            </Button>
            <Button variant="secondary" onClick={() => exportAll("xls")}>
              <Download aria-hidden className="size-4" /> Excel
            </Button>
            {canWrite("stock.receive") ? (
              <Button onClick={() => setReceiving(true)}>
                <PackagePlus aria-hidden className="size-4" /> Entrée de stock
              </Button>
            ) : null}
          </>
        }
      />
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un produit" className="pl-9" aria-label="Rechercher" />
      </div>
      <Tabs
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setLimit(PAGE);
        }}
        options={[
          { value: "all", label: "Tous" },
          { value: "low", label: "Stock faible" },
          { value: "out", label: "Rupture" },
          { value: "expiring", label: "Expire sous 90 j" },
          { value: "expired", label: "Périmés" },
        ]}
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucun produit" text="Aucun produit ne correspond à ce filtre." /> : null}
      {data && data.length > 0 ? (
        <>
          <ResponsiveList
            items={data}
            keyOf={(r) => r.product_id}
            onRowClick={setSelected}
            columns={[
              {
                header: "Produit",
                cell: (r) => (
                  <div>
                    <p className="font-medium">
                      {r.name} {r.dosage ? <span className="text-muted">{r.dosage}</span> : null}
                    </p>
                    <p className="text-xs text-muted">{r.generic_name}</p>
                  </div>
                ),
              },
              { header: "Vendable", cell: (r) => <StockQty r={r} />, align: "right" },
              { header: "Périmé", cell: (r) => (r.expired ? <span className="text-red-700">{r.expired}</span> : "0"), align: "right" },
              { header: "Prochaine péremption", cell: (r) => <ExpiryBadge date={r.next_expiry} /> },
              ...(showCosts ? [{ header: "Valeur", cell: (r: Level) => formatMoney(Number(r.cost_value ?? 0), currency), align: "right" as const }] : []),
            ]}
            renderCard={(r) => (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {r.name} {r.dosage ? <span className="text-muted">{r.dosage}</span> : null}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <ExpiryBadge date={r.next_expiry} />
                    {r.expired ? <Badge tone="red">{r.expired} périmé(s)</Badge> : null}
                  </div>
                </div>
                <StockQty r={r} />
              </div>
            )}
          />
          {total > data.length ? (
            <Button variant="secondary" loading={loading} onClick={() => setLimit((l) => l + PAGE)}>
              Afficher plus ({total - data.length} restants)
            </Button>
          ) : null}
        </>
      ) : null}
      {receiving ? (
        <ReceiveDialog
          onClose={() => setReceiving(false)}
          onDone={() => {
            setReceiving(false);
            void reload();
          }}
        />
      ) : null}
      {selected ? <BatchesDialog level={selected} onClose={() => setSelected(null)} onChanged={reload} /> : null}
    </>
  );
}

function StockQty({ r }: { r: Level }) {
  const tone = r.sellable === 0 ? "text-red-700" : r.sellable <= r.min_stock ? "text-amber-700" : "text-ink";
  return (
    <span className={`text-right font-semibold tabular-nums ${tone}`}>
      {formatNumber(r.sellable)} <span className="text-xs font-normal text-muted">{r.base_unit}</span>
    </span>
  );
}

export function ExpiryBadge({ date }: { date: string | null }) {
  if (!date) return <span className="text-xs text-muted">-</span>;
  const days = daysUntil(date);
  const tone = days <= 0 ? "red" : days <= 30 ? "red" : days <= 90 ? "amber" : "gray";
  return <Badge tone={tone}>{days <= 0 ? "Périmé" : `${formatDate(date)} (${days} j)`}</Badge>;
}

function ReceiveDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { pharmacyId, branchId, currency, ws } = useWorkspace();
  const toast = useToast();
  const [product, setProduct] = useState<PickedProduct | null>(null);
  const [unitId, setUnitId] = useState("");
  const [saving, setSaving] = useState(false);
  const [branch, setBranch] = useState(branchId);

  const { data } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [suppliers, units] = await Promise.all([
      supabase.from("suppliers").select("id, name").eq("pharmacy_id", pharmacyId).eq("status", "active").order("name"),
      product ? supabase.from("product_units").select("id, name, factor").eq("product_id", product.id).order("factor") : Promise.resolve({ data: [], error: null }),
    ]);
    return { suppliers: suppliers.data ?? [], units: (units.data ?? []) as { id: string; name: string; factor: number }[] };
  }, [pharmacyId, product?.id]);

  const factor = data?.units.find((u) => u.id === unitId)?.factor ?? 1;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!product) return;
    const f = new FormData(e.currentTarget);
    const qty = Number(f.get("quantity")) * factor;
    const cost = Number(f.get("unit_cost")) / factor;
    setSaving(true);
    const res = await supabaseBrowser().rpc("stock_receive", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branch,
      p_product_id: product.id,
      p_batch_number: String(f.get("batch_number")).trim(),
      p_expires_on: String(f.get("expires_on")),
      p_quantity: qty,
      p_unit_cost: Math.round(cost * 10000) / 10000,
      p_supplier_id: String(f.get("supplier_id") || "") || undefined,
      p_manufactured_on: String(f.get("manufactured_on") || "") || undefined,
      p_reason: String(f.get("reason") || "").trim() || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(`${qty} ${product.base_unit}(s) de ${product.name} ajouté(s) au stock.`);
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Entrée de stock"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="receive-form" loading={saving} disabled={!product}>
            Enregistrer l&apos;entrée
          </Button>
        </>
      }
    >
      {!product ? (
        <ProductPicker autoFocus onPick={setProduct} />
      ) : (
        <form id="receive-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-brand-50 p-3 text-sm sm:col-span-2">
            <span className="font-medium">
              {product.name} {product.dosage}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setProduct(null)}>
              Changer
            </Button>
          </div>
          {ws.branches.length > 1 ? (
            <Field label="Succursale" className="sm:col-span-2">
              <Select value={branch} onChange={(e) => setBranch(e.target.value)}>
                {ws.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Numéro de lot">
            <Input name="batch_number" required maxLength={60} />
          </Field>
          <Field label="Date de péremption">
            <Input name="expires_on" type="date" required />
          </Field>
          <Field label="Conditionnement reçu">
            <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">{product.base_unit}</option>
              {data?.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.factor} {product.base_unit})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantité reçue" hint={factor > 1 ? `Soit quantité × ${factor} ${product.base_unit}(s)` : undefined}>
            <Input name="quantity" type="number" min={1} step={1} inputMode="numeric" required />
          </Field>
          <Field label={`Coût d'achat par ${factor > 1 ? "conditionnement" : product.base_unit} (${currency})`}>
            <Input name="unit_cost" type="number" min={0} step="0.0001" inputMode="decimal" required />
          </Field>
          <Field label="Fournisseur" hint="Facultatif">
            <Select name="supplier_id" defaultValue="">
              <option value="">-</option>
              {data?.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date de fabrication" hint="Facultatif">
            <Input name="manufactured_on" type="date" />
          </Field>
          <Field label="Motif" hint="Ex. stock initial, don…">
            <Input name="reason" maxLength={200} />
          </Field>
        </form>
      )}
    </Modal>
  );
}

type Batch = Database["public"]["Tables"]["product_batches"]["Row"] & { branches: { name: string } | null };

const ADJUST_TYPES = [
  { value: "adjustment", label: "Correction (+ ou -)" },
  { value: "loss", label: "Perte ou vol" },
  { value: "expiry", label: "Retrait pour péremption" },
  { value: "supplier_return", label: "Retour fournisseur" },
  { value: "exit", label: "Autre sortie" },
];

function BatchesDialog({ level, onClose, onChanged }: { level: Level; onClose: () => void; onChanged: () => void }) {
  const { pharmacyId, branchId, currency, can, canWrite } = useWorkspace();
  const toast = useToast();
  const [adjusting, setAdjusting] = useState<Batch | null>(null);
  const [saving, setSaving] = useState(false);
  const { data, error, reload } = useAsync(async () => {
    let req = supabaseBrowser()
      .from("product_batches")
      .select("*, branches(name)")
      .eq("pharmacy_id", pharmacyId)
      .eq("product_id", level.product_id)
      .gt("quantity_remaining", 0)
      .order("expires_on");
    if (branchId) req = req.eq("branch_id", branchId);
    return unwrap(await req) as Batch[];
  }, [pharmacyId, branchId, level.product_id]);

  const mayAdjust = canWrite("stock.adjust") || canWrite("expiry.manage");

  async function submitAdjust(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!adjusting) return;
    const f = new FormData(e.currentTarget);
    const type = String(f.get("type"));
    const qty = Number(f.get("quantity"));
    const delta = type === "adjustment" ? qty : -Math.abs(qty);
    setSaving(true);
    const res = await supabaseBrowser().rpc("stock_adjust", {
      p_batch_id: adjusting.id,
      p_delta: delta,
      p_type: type,
      p_reason: String(f.get("reason")).trim(),
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success(`Stock mis à jour : ${res.data} ${level.base_unit}(s) restant(s) dans le lot.`);
    setAdjusting(null);
    void reload();
    onChanged();
  }

  return (
    <Modal open wide onClose={onClose} title={`${level.name} : lots`}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <p className="text-sm text-muted">Aucun lot en stock.</p> : null}
      <ul className="flex flex-col gap-2">
        {data?.map((b) => (
          <li key={b.id} className="rounded-xl border border-line p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Lot {b.batch_number}</span>
              <ExpiryBadge date={b.expires_on} />
              {b.status !== "active" ? <Badge tone="amber">{label(statusLabels, b.status)}</Badge> : null}
              <span className="ml-auto font-semibold tabular-nums">
                {formatNumber(b.quantity_remaining)} {level.base_unit}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {b.branches?.name} · reçu le {formatDate(b.received_at)} · {formatNumber(b.quantity_received)} reçu(s)
              {can("products.view_costs") ? ` · coût ${formatMoney(Number(b.unit_cost), currency)}` : ""}
            </p>
            {mayAdjust && adjusting?.id !== b.id ? (
              <Button variant="soft" size="sm" className="mt-2" onClick={() => setAdjusting(b)}>
                Ajuster ou sortir du stock
              </Button>
            ) : null}
            {adjusting?.id === b.id ? (
              <form onSubmit={submitAdjust} className="mt-3 grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-2">
                <Field label="Type de mouvement">
                  <Select name="type" defaultValue={new Date(b.expires_on) <= new Date() ? "expiry" : "adjustment"}>
                    {ADJUST_TYPES.filter((t) => (t.value === "expiry" ? can("expiry.manage") : can("stock.adjust"))).map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quantité" hint="Pour une correction, négatif pour retirer">
                  <Input name="quantity" type="number" step={1} required inputMode="numeric" />
                </Field>
                <Field label="Motif (obligatoire)" className="sm:col-span-2">
                  <Textarea name="reason" required minLength={3} rows={2} />
                </Field>
                <div className="flex gap-2 sm:col-span-2">
                  <Button type="submit" size="sm" loading={saving}>
                    Valider
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setAdjusting(null)}>
                    Annuler
                  </Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
