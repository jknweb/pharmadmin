"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, PageHeader, ResponsiveList, SkeletonRows, Stat, Tabs } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { exportRows } from "@/lib/export";
import type { Database } from "@/lib/supabase/database.types";

type Row = Database["public"]["Functions"]["expiry_report"]["Returns"][number];

export function ExpiryView() {
  const { pharmacyId, branchId, currency, can, canWrite, ws } = useWorkspace();
  const toast = useToast();
  const params = useSearchParams();
  const thresholds = [...(ws.pharmacy.settings?.expiry_thresholds_days ?? [7, 15, 30, 60, 90])].sort((a, b) => a - b);
  const initial = Number(params.get("jours") ?? thresholds[thresholds.length - 1]);
  const [days, setDays] = useState(Number.isFinite(initial) ? initial : 90);
  const [busy, setBusy] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    const res = await supabaseBrowser().rpc("expiry_report", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId || undefined,
      p_days: days,
      p_include_expired: true,
    });
    return unwrap(res);
  }, [pharmacyId, branchId, days]);

  const expired = data?.filter((r) => r.days_left <= 0) ?? [];
  const soon = data?.filter((r) => r.days_left > 0) ?? [];
  const value = (rows: Row[]) => rows.reduce((s, r) => s + Number(can("products.view_costs") ? (r.cost_value ?? 0) : r.sale_value), 0);

  async function withdraw(r: Row) {
    if (!confirm(`Retirer ${r.quantity} ${r.base_unit}(s) du lot ${r.batch_number} (${r.product_name}) ? Le mouvement sera tracé.`)) return;
    setBusy(r.batch_id);
    const res = await supabaseBrowser().rpc("stock_adjust", {
      p_batch_id: r.batch_id,
      p_delta: -r.quantity,
      p_type: "expiry",
      p_reason: `Lot périmé le ${formatDate(r.expires_on)}, retiré de la vente`,
    });
    setBusy(null);
    if (res.error) return toast.error(res.error);
    toast.success("Lot retiré du stock.");
    void reload();
  }

  const rows = days === 0 ? expired : (data ?? []);

  return (
    <>
      <PageHeader
        title="Dates d'expiration"
        description="Les lots périmés sont bloqués à la vente. Les plus proches de la date sortent en premier (FEFO)."
        actions={
          data ? (
            <>
              {(["csv", "xls"] as const).map((fmt) => (
                <Button
                  key={fmt}
                  variant="secondary"
                  onClick={() =>
                    exportRows(
                      fmt,
                      rows,
                      [
                        { header: "Produit", value: (r) => r.product_name },
                        { header: "Lot", value: (r) => r.batch_number },
                        { header: "Succursale", value: (r) => r.branch_name },
                        { header: "Péremption", value: (r) => r.expires_on },
                        { header: "Jours restants", value: (r) => r.days_left },
                        { header: "Quantité", value: (r) => r.quantity },
                        { header: "Unité", value: (r) => r.base_unit },
                        { header: `Valeur vente (${currency})`, value: (r) => Number(r.sale_value) },
                      ],
                      "peremptions",
                    )
                  }
                >
                  <Download aria-hidden className="size-4" /> {fmt === "csv" ? "CSV" : "Excel"}
                </Button>
              ))}
            </>
          ) : null
        }
      />
      <Tabs
        value={String(days)}
        onChange={(v) => setDays(Number(v))}
        options={[{ value: "0", label: "Périmés" }, ...thresholds.map((t) => ({ value: String(t), label: `≤ ${t} jours` }))]}
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data ? (
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Lots périmés" value={expired.length} hint={formatMoney(value(expired), currency)} tone={expired.length ? "red" : undefined} />
          <Stat label={`Expirent sous ${days || thresholds[0]} j`} value={soon.length} hint={formatMoney(value(soon), currency)} tone={soon.length ? "amber" : undefined} />
        </div>
      ) : null}
      {data && rows.length === 0 ? <EmptyState title="Rien à signaler" text="Aucun lot dans cette période." /> : null}
      {rows.length > 0 ? (
        <ResponsiveList
          items={rows}
          keyOf={(r) => r.batch_id}
          columns={[
            { header: "Produit", cell: (r) => <span className="font-medium">{r.product_name}</span> },
            { header: "Lot", cell: (r) => r.batch_number },
            { header: "Succursale", cell: (r) => r.branch_name },
            { header: "Péremption", cell: (r) => <DaysBadge r={r} /> },
            { header: "Quantité", cell: (r) => `${formatNumber(r.quantity)} ${r.base_unit}`, align: "right" },
            {
              header: "",
              cell: (r) =>
                r.days_left <= 0 && canWrite("expiry.manage") ? (
                  <Button size="sm" variant="danger" loading={busy === r.batch_id} onClick={() => withdraw(r)}>
                    Retirer
                  </Button>
                ) : null,
            },
          ]}
          renderCard={(r) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.product_name}</p>
                  <p className="text-xs text-muted">
                    Lot {r.batch_number} · {r.branch_name}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatNumber(r.quantity)} <span className="text-xs font-normal text-muted">{r.base_unit}</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <DaysBadge r={r} />
                {r.days_left <= 0 && canWrite("expiry.manage") ? (
                  <Button size="sm" variant="danger" loading={busy === r.batch_id} onClick={() => withdraw(r)}>
                    Retirer du stock
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        />
      ) : null}
    </>
  );
}

function DaysBadge({ r }: { r: Row }) {
  if (r.days_left <= 0) return <Badge tone="red">Périmé depuis le {formatDate(r.expires_on)}</Badge>;
  return (
    <Badge tone={r.days_left <= 30 ? "red" : r.days_left <= 60 ? "amber" : "gray"}>
      {formatDate(r.expires_on)} · {r.days_left} j
    </Badge>
  );
}
