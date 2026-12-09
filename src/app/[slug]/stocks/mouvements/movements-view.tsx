"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { Button, EmptyState, ErrorBox, Field, Input, PageHeader, ResponsiveList, Select, SkeletonRows } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime, formatNumber, label, movementLabels, todayIso } from "@/lib/format";
import { exportRows } from "@/lib/export";

type Movement = {
  id: string;
  created_at: string;
  movement_type: string;
  quantity: number;
  balance_after: number;
  reason: string | null;
  products: { name: string; base_unit: string } | null;
  product_batches: { batch_number: string } | null;
  branches: { name: string } | null;
};

const PAGE = 50;

export function MovementsView() {
  const { pharmacyId, branchId } = useWorkspace();
  const [type, setType] = useState("");
  const [from, setFrom] = useState(todayIso(-30));
  const [to, setTo] = useState(todayIso());
  const [limit, setLimit] = useState(PAGE);

  const { data, error, loading, reload } = useAsync(async () => {
    let req = supabaseBrowser()
      .from("stock_movements")
      .select("id, created_at, movement_type, quantity, balance_after, reason, products(name, base_unit), product_batches(batch_number), branches(name)", { count: "exact" })
      .eq("pharmacy_id", pharmacyId)
      .gte("created_at", `${from}T00:00:00`)
      .lte("created_at", `${to}T23:59:59.999`)
      .order("created_at", { ascending: false })
      .range(0, limit - 1);
    if (branchId) req = req.eq("branch_id", branchId);
    if (type) req = req.eq("movement_type", type);
    const res = await req;
    return { rows: unwrap(res) as unknown as Movement[], count: res.count ?? 0 };
  }, [pharmacyId, branchId, type, from, to, limit]);

  return (
    <>
      <PageHeader
        title="Mouvements de stock"
        description="Historique non modifiable de chaque entrée et sortie."
        actions={
          data?.rows.length ? (
            <Button
              variant="secondary"
              onClick={() =>
                exportRows(
                  "csv",
                  data.rows,
                  [
                    { header: "Date", value: (r) => formatDateTime(r.created_at) },
                    { header: "Type", value: (r) => label(movementLabels, r.movement_type) },
                    { header: "Produit", value: (r) => r.products?.name },
                    { header: "Lot", value: (r) => r.product_batches?.batch_number },
                    { header: "Succursale", value: (r) => r.branches?.name },
                    { header: "Quantité", value: (r) => r.quantity },
                    { header: "Solde du lot", value: (r) => r.balance_after },
                    { header: "Motif", value: (r) => r.reason },
                  ],
                  "mouvements",
                )
              }
            >
              <Download aria-hidden className="size-4" /> CSV
            </Button>
          ) : null
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Du">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Au">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Type" className="col-span-2 sm:col-span-1">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tous</option>
            {Object.entries(movementLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.rows.length === 0 ? <EmptyState title="Aucun mouvement" text="Aucun mouvement sur cette période." /> : null}
      {data && data.rows.length > 0 ? (
        <>
          <ResponsiveList
            items={data.rows}
            keyOf={(m) => m.id}
            columns={[
              { header: "Date", cell: (m) => formatDateTime(m.created_at) },
              { header: "Type", cell: (m) => label(movementLabels, m.movement_type) },
              { header: "Produit", cell: (m) => <span className="font-medium">{m.products?.name}</span> },
              { header: "Lot", cell: (m) => m.product_batches?.batch_number },
              { header: "Qté", cell: (m) => <Qty q={m.quantity} />, align: "right" },
              { header: "Solde", cell: (m) => formatNumber(m.balance_after), align: "right" },
              { header: "Motif", cell: (m) => <span className="text-xs text-muted">{m.reason}</span> },
            ]}
            renderCard={(m) => (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.products?.name}</p>
                  <p className="text-xs text-muted">
                    {label(movementLabels, m.movement_type)} · lot {m.product_batches?.batch_number} · {formatDateTime(m.created_at)}
                  </p>
                  {m.reason ? <p className="text-xs text-muted">{m.reason}</p> : null}
                </div>
                <Qty q={m.quantity} />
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
    </>
  );
}

function Qty({ q }: { q: number }) {
  return <span className={`font-semibold tabular-nums ${q < 0 ? "text-red-700" : "text-brand-700"}`}>{q > 0 ? `+${q}` : q}</span>;
}
