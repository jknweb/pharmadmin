"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Printer } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWorkspace } from "@/components/workspace-provider";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Select, SkeletonRows, Stat, Tabs } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatMoney, formatNumber, todayIso } from "@/lib/format";
import { exportRows, type ExportColumn } from "@/lib/export";

type Tab = "sales" | "payments" | "products" | "financial" | "stock";
type Table = { title: string; columns: (ExportColumn<Record<string, unknown>> & { money?: boolean; align?: "right" })[]; rows: Record<string, unknown>[] };

export function ReportsView() {
  const { pharmacyId, currency, can, ws } = useWorkspace();
  const [tab, setTab] = useState<Tab>("sales");
  const [from, setFrom] = useState(todayIso(-29));
  const [to, setTo] = useState(todayIso());
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState("day");
  const [order, setOrder] = useState("top");
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const b = branch || undefined;
  const { data, error, loading, reload } = useAsync(async (): Promise<{ table: Table; financial?: Record<string, number | null> }> => {
    const supabase = supabaseBrowser();
    const range = { p_pharmacy_id: pharmacyId, p_from: from, p_to: to, p_branch_id: b };
    if (tab === "sales") {
      const rows = unwrap(await supabase.rpc("report_sales", { ...range, p_group: group }));
      return {
        table: {
          title: `Ventes par ${group === "day" ? "jour" : group === "user" ? "vendeur" : "succursale"}`,
          rows: rows as unknown as Record<string, unknown>[],
          columns: [
            { header: group === "day" ? "Jour" : group === "user" ? "Vendeur" : "Succursale", value: (r) => (group === "day" ? formatDate(String(r.key)) : String(r.label ?? "")) },
            { header: "Ventes", value: (r) => Number(r.sales_count), align: "right" },
            { header: "Chiffre d'affaires", value: (r) => Number(r.revenue), money: true, align: "right" },
            { header: "Remises", value: (r) => Number(r.discounts), money: true, align: "right" },
            { header: "Retours", value: (r) => Number(r.refunds), money: true, align: "right" },
            { header: "Annulées", value: (r) => Number(r.voided_count), align: "right" },
          ],
        },
      };
    }
    if (tab === "payments") {
      const rows = unwrap(await supabase.rpc("report_payment_methods", range));
      return {
        table: {
          title: "Encaissements par mode de paiement",
          rows: rows as unknown as Record<string, unknown>[],
          columns: [
            { header: "Mode", value: (r) => String(r.method_name) },
            { header: "Devise", value: (r) => String(r.currency) },
            { header: "Entrées", value: (r) => Number(r.amount_in), align: "right" },
            { header: "Sorties", value: (r) => Number(r.amount_out), align: "right" },
            { header: "Net", value: (r) => Number(r.net), align: "right" },
            { header: `Net en ${currency}`, value: (r) => Number(r.net_in_base), money: true, align: "right" },
          ],
        },
      };
    }
    if (tab === "products") {
      const rows = unwrap(await supabase.rpc("report_products", { ...range, p_order: order, p_limit: 50 }));
      const costs = can("reports.financial");
      return {
        table: {
          title: order === "top" ? "Produits les plus vendus" : order === "least" ? "Produits les moins vendus" : "Produits par marge",
          rows: rows as unknown as Record<string, unknown>[],
          columns: [
            { header: "Produit", value: (r) => String(r.product_name) },
            { header: "Quantité", value: (r) => Number(r.quantity), align: "right" },
            { header: "Unité", value: (r) => String(r.base_unit) },
            { header: "Chiffre d'affaires", value: (r) => Number(r.revenue), money: true, align: "right" },
            ...(costs
              ? [
                  { header: "Coût", value: (r: Record<string, unknown>) => Number(r.cost ?? 0), money: true, align: "right" as const },
                  { header: "Marge", value: (r: Record<string, unknown>) => Number(r.margin ?? 0), money: true, align: "right" as const },
                ]
              : []),
          ],
        },
      };
    }
    if (tab === "financial") {
      const f = unwrap(await supabase.rpc("report_financial", range)) as unknown as Record<string, number | null>;
      const rows = [
        ["Ventes brutes", f.gross_sales],
        ["Retours", f.returns],
        ["Chiffre d'affaires net", f.net_revenue],
        ["Coût des produits vendus", f.cogs],
        ["Marge brute", f.gross_margin],
        ["Dépenses", f.expenses],
        ["Pertes et péremptions", f.losses],
        ["Résultat net", f.net_result],
        ["Achats réceptionnés", f.purchases_received],
      ].map(([k, v]) => ({ label: k, value: Number(v ?? 0) }));
      return {
        financial: f,
        table: {
          title: "Compte de résultat simplifié",
          rows,
          columns: [
            { header: "Poste", value: (r) => String(r.label) },
            { header: `Montant (${currency})`, value: (r) => Number(r.value), money: true, align: "right" },
          ],
        },
      };
    }
    const rows = unwrap(await supabase.rpc("report_stock_valuation", { p_pharmacy_id: pharmacyId, p_branch_id: b }));
    return {
      table: {
        title: "Valorisation du stock",
        rows: rows as unknown as Record<string, unknown>[],
        columns: [
          { header: "Succursale", value: (r) => String(r.branch_name) },
          { header: "Produit", value: (r) => String(r.product_name) },
          { header: "Quantité", value: (r) => Number(r.quantity), align: "right" },
          { header: "Unité", value: (r) => String(r.base_unit) },
          { header: "Valeur au coût", value: (r) => Number(r.cost_value ?? 0), money: true, align: "right" },
          { header: "Valeur de vente", value: (r) => Number(r.sale_value), money: true, align: "right" },
        ],
      },
    };
  }, [pharmacyId, tab, from, to, b, group, order]);

  const tabs: { value: Tab; label: string }[] = [
    { value: "sales", label: "Ventes" },
    { value: "payments", label: "Paiements" },
    { value: "products", label: "Produits" },
    ...(can("reports.financial") ? [{ value: "financial" as const, label: "Financier" }, { value: "stock" as const, label: "Valeur du stock" }] : []),
  ];
  const table = data?.table;
  const fileBase = `${tab}-${from}-${to}`;
  const cell = (c: Table["columns"][number], r: Record<string, unknown>) => {
    const v = c.value(r);
    if (c.money && typeof v === "number") return formatMoney(v, currency);
    if (typeof v === "number") return formatNumber(v);
    return v ?? "";
  };
  const periodLabel = tab === "stock" ? `au ${formatDate(todayIso())}` : `du ${formatDate(from)} au ${formatDate(to)}`;
  const branchLabel = branch ? ws.branches.find((x) => x.id === branch)?.name : "Toutes les succursales";

  return (
    <>
      <PageHeader
        title="Rapports"
        actions={
          table?.rows.length ? (
            <>
              <Button variant="secondary" onClick={() => exportRows("csv", table.rows, table.columns, fileBase)}>
                <Download aria-hidden className="size-4" /> CSV
              </Button>
              <Button variant="secondary" onClick={() => exportRows("xls", table.rows, table.columns, fileBase)}>
                <Download aria-hidden className="size-4" /> Excel
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer aria-hidden className="size-4" /> PDF
              </Button>
            </>
          ) : null
        }
      />
      <Tabs value={tab} onChange={setTab} options={tabs} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tab !== "stock" ? (
          <>
            <Field label="Du">
              <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Au">
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </>
        ) : null}
        {ws.branches.length > 1 ? (
          <Field label="Succursale">
            <Select value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">Toutes</option>
              {ws.branches.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {tab === "sales" ? (
          <Field label="Regrouper par">
            <Select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="day">Jour</option>
              <option value="user">Vendeur</option>
              <option value="branch">Succursale</option>
            </Select>
          </Field>
        ) : null}
        {tab === "products" ? (
          <Field label="Classement">
            <Select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="top">Plus vendus</option>
              <option value="least">Moins vendus</option>
              {can("reports.financial") ? <option value="margin">Meilleure marge</option> : null}
            </Select>
          </Field>
        ) : null}
      </div>

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}

      {data?.financial ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="CA net" value={formatMoney(Number(data.financial.net_revenue ?? 0), currency)} tone="green" />
          <Stat
            label="Marge brute"
            value={formatMoney(Number(data.financial.gross_margin ?? 0), currency)}
            hint={data.financial.gross_margin_rate !== null ? `${data.financial.gross_margin_rate} %` : undefined}
          />
          <Stat label="Dépenses et pertes" value={formatMoney(Number(data.financial.expenses ?? 0) + Number(data.financial.losses ?? 0), currency)} tone="amber" />
          <Stat label="Résultat net" value={formatMoney(Number(data.financial.net_result ?? 0), currency)} tone={Number(data.financial.net_result) < 0 ? "red" : "green"} />
        </div>
      ) : null}

      {tab === "sales" && group === "day" && table && table.rows.length > 1 ? (
        <Card>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={table.rows.map((r) => ({ label: formatDate(String(r.key)).slice(0, 5), revenue: Number(r.revenue) }))}>
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={48} tickFormatter={(v: number) => formatNumber(v)} />
                <Tooltip formatter={(v) => formatMoney(Number(v), currency)} cursor={{ fill: "#eef5f2" }} />
                <Bar dataKey="revenue" name="Ventes" fill="#1b4d42" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      ) : null}

      {table && table.rows.length === 0 ? <EmptyState title="Aucune donnée" text="Aucune opération sur cette période." /> : null}
      {table && table.rows.length > 0 ? (
        <div className="overflow-x-auto rounded-card bg-surface shadow-card ring-1 ring-black/[0.03]">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                {table.columns.map((c) => (
                  <th key={c.header} className={`whitespace-nowrap px-3 py-3 font-medium ${c.align === "right" ? "text-right" : ""}`}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {table.columns.map((c) => (
                    <td key={c.header} className={`whitespace-nowrap px-3 py-2.5 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                      {cell(c, r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {mounted && table
        ? createPortal(
            <div className="print-only p-4 text-[11px] text-black">
              <h1 className="text-lg font-bold">{ws.pharmacy.name}</h1>
              <p>
                {table.title} · {periodLabel} · {branchLabel}
              </p>
              <table className="mt-3 w-full border-collapse">
                <thead>
                  <tr>
                    {table.columns.map((c) => (
                      <th key={c.header} className={`border-b border-black py-1 pr-2 text-left ${c.align === "right" ? "text-right" : ""}`}>
                        {c.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((r, i) => (
                    <tr key={i}>
                      {table.columns.map((c) => (
                        <td key={c.header} className={`border-b border-gray-300 py-1 pr-2 ${c.align === "right" ? "text-right" : ""}`}>
                          {cell(c, r)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3">Édité le {new Date().toLocaleString("fr-FR")} · PharmaGest</p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
