"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  Package,
  PackagePlus,
  PackageX,
  Percent,
  ReceiptText,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWorkspace } from "@/components/workspace-provider";
import { ButtonLink, Card, CardTitle, CornerLink, EmptyState, ErrorBox, IconChip, PageHeader, SkeletonRows, Stat } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatMoney, formatNumber } from "@/lib/format";

type Summary = {
  currency: string;
  today: { sales_count: number; revenue: number; gross_margin: number | null };
  month: { sales_count: number; revenue: number; gross_margin: number | null };
  last_7_days: { day: string; revenue: number }[];
  stock: { products: number; low: number; out: number; expiring: number; expiring_30: number; expired: number; value: number | null };
  top_products: { name: string; quantity: number; base_unit: string; revenue: number }[];
  open_cash_sessions: number;
  pending_transfers: number;
  pending_orders: number;
  has_exchange_rate: boolean;
};

const dayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function Dashboard() {
  const { pharmacyId, branchId, can, href, ws } = useWorkspace();
  const allowed = can("dashboard.view");
  const { data, error, loading, reload } = useAsync(async () => {
    if (!allowed) return null;
    const res = await supabaseBrowser().rpc("dashboard_summary", { p_pharmacy_id: pharmacyId, p_branch_id: branchId || undefined });
    return unwrap(res) as unknown as Summary;
  }, [pharmacyId, branchId, allowed]);

  if (!allowed) {
    return (
      <>
        <PageHeader title={`Bonjour`} description={ws.pharmacy.name} />
        <div className="grid gap-3 sm:grid-cols-2">
          {can("sales.create") ? (
            <ButtonLink href={href("/ventes")} className="min-h-16 text-base">
              <ShoppingCart aria-hidden className="size-5" /> Nouvelle vente
            </ButtonLink>
          ) : null}
          {can("stock.view") ? (
            <ButtonLink href={href("/stocks")} variant="secondary" className="min-h-16 text-base">
              <Boxes aria-hidden className="size-5" /> Consulter le stock
            </ButtonLink>
          ) : null}
        </div>
      </>
    );
  }

  const c = data?.currency ?? ws.pharmacy.base_currency;
  const branchName = ws.branches.find((b) => b.id === branchId)?.name;
  const chart = data
    ? data.last_7_days.map((d, idx) => ({
        ...d,
        revenue: Number(d.revenue),
        label: dayFmt.format(new Date(`${d.day}T12:00:00`)),
        last: idx === data.last_7_days.length - 1,
      }))
    : [];
  const cash = ws.open_cash_session;

  return (
    <>
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h1 className="text-lg font-bold tracking-tight sm:text-2xl">Bonjour</h1>
          <p className="mt-0.5 text-[13px] text-muted">{branchName ?? ws.pharmacy.name}</p>
        </div>
        {can("sales.create") ? (
          <ButtonLink href={href("/ventes")} className="w-full sm:w-auto">
            <ShoppingCart aria-hidden className="size-4" /> Nouvelle vente
          </ButtonLink>
        ) : null}
      </Card>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows rows={4} /> : null}
      {data ? (
        <>
          {ws.pharmacy.secondary_currency && !data.has_exchange_rate && can("exchange_rates.manage") ? (
            <Link href={href("/parametres")} className="flex items-center gap-3 rounded-card bg-accent-100 p-3.5 text-sm font-medium text-amber-900">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-400 text-brand-900">
                <AlertTriangle aria-hidden className="size-4" />
              </span>
              <span className="flex-1">Aucun taux de change défini : les paiements en {ws.pharmacy.secondary_currency} sont impossibles.</span>
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          ) : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Ventes du jour"
              value={formatMoney(Number(data.today.revenue), c)}
              hint={<Pulse>{data.today.sales_count} vente(s)</Pulse>}
              icon={<TrendingUp aria-hidden className="size-4" />}
            />
            <Stat
              label="Ventes du mois"
              value={formatMoney(Number(data.month.revenue), c)}
              hint={`${data.month.sales_count} vente(s)`}
              icon={<CalendarDays aria-hidden className="size-4" />}
            />
            {data.month.gross_margin !== null ? (
              <Stat
                label="Marge brute du mois"
                value={formatMoney(Number(data.month.gross_margin), c)}
                hint={`Aujourd'hui : ${formatMoney(Number(data.today.gross_margin ?? 0), c)}`}
                icon={<Percent aria-hidden className="size-4" />}
                tone="amber"
              />
            ) : (
              <Stat label="Produits actifs" value={formatNumber(data.stock.products)} icon={<Package aria-hidden className="size-4" />} />
            )}
            {data.stock.value !== null ? (
              <Stat label="Valeur du stock" value={formatMoney(Number(data.stock.value), c)} hint="Au coût d'achat" icon={<Boxes aria-hidden className="size-4" />} />
            ) : (
              <Stat label="Caisses ouvertes" value={data.open_cash_sessions} icon={<Wallet aria-hidden className="size-4" />} />
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="hero-card flex flex-col gap-4 rounded-card p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-white/10">
                  <Wallet aria-hidden className="size-5" />
                </span>
                {can("cash.open_close") || can("cash.view_all") ? <CornerLink href={href("/caisse")} label="Ouvrir la caisse" light /> : null}
              </div>
              <div>
                <p className="text-lg font-bold">Ma caisse</p>
                <p className="mt-1 flex items-center gap-2 text-sm text-white/75">
                  <span className={`size-2 rounded-full ${cash ? "bg-green-400" : "bg-white/40"}`} />
                  {cash ? `Ouverte depuis ${timeFmt.format(new Date(cash.opened_at))}` : "Aucune session ouverte"}
                </p>
              </div>
              <div className="relative z-10 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-white/65">Caisses ouvertes</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{data.open_cash_sessions}</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-white/65">Ventes du jour</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{data.today.sales_count}</p>
                </div>
              </div>
              {can("sales.create") ? (
                <Link
                  href={href("/ventes")}
                  className="relative z-10 flex min-h-12 items-center justify-between rounded-full bg-white pl-5 pr-1.5 text-sm font-semibold text-brand-800"
                >
                  Aller au point de vente
                  <span className="grid size-9 place-items-center rounded-full bg-brand-700 text-white">
                    <ChevronRight aria-hidden className="size-4" />
                  </span>
                </Link>
              ) : null}
            </div>

            <Card className="lg:col-span-2">
              <CardTitle
                title="Chiffre d'affaires"
                subtitle={
                  <>
                    7 derniers jours · total{" "}
                    <strong className="text-ink">{formatMoney(chart.reduce((t, d) => t + d.revenue, 0), c)}</strong>
                  </>
                }
                href={can("reports.view") ? href("/rapports") : undefined}
              />
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} barCategoryGap="28%">
                    <CartesianGrid vertical={false} stroke="#e6eae8" strokeDasharray="3 4" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "#6b7672" }} />
                    <YAxis tickLine={false} axisLine={false} fontSize={10} width={44} tick={{ fill: "#6b7672" }} tickFormatter={(v: number) => formatNumber(v)} />
                    <Tooltip
                      formatter={(v) => formatMoney(Number(v), c)}
                      labelFormatter={(l) => String(l)}
                      cursor={{ fill: "#eef5f2", radius: 10 }}
                      contentStyle={{ borderRadius: 12, border: "none", background: "#153e35", color: "#fff", fontSize: 12 }}
                      itemStyle={{ color: "#fff" }}
                      labelStyle={{ color: "#b7d5ca" }}
                    />
                    <Bar dataKey="revenue" name="Ventes" radius={[10, 10, 10, 10]}>
                      {chart.map((d) => (
                        <Cell key={d.day} fill={d.last ? "#1b4d42" : "#c9ddd6"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AlertTile href={href("/stocks?filtre=out")} label="Ruptures" value={data.stock.out} tone="red" icon={<PackageX aria-hidden className="size-4" />} />
            <AlertTile href={href("/stocks?filtre=low")} label="Stock faible" value={data.stock.low} tone="amber" icon={<TrendingDown aria-hidden className="size-4" />} />
            <AlertTile
              href={href("/stocks/peremptions?jours=30")}
              label="Expirent sous 30 j"
              value={data.stock.expiring_30}
              tone="amber"
              icon={<CalendarClock aria-hidden className="size-4" />}
            />
            <AlertTile href={href("/stocks/peremptions?jours=0")} label="Lots périmés" value={data.stock.expired} tone="red" icon={<AlertTriangle aria-hidden className="size-4" />} />
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardTitle title="Meilleures ventes du mois" subtitle="Classement par chiffre d'affaires" href={can("reports.view") ? href("/rapports") : undefined} />
              {data.top_products.length === 0 ? (
                <p className="text-sm text-muted">Aucune vente ce mois-ci.</p>
              ) : (
                <ol className="flex flex-col gap-3 text-sm">
                  {data.top_products.map((p, i) => {
                    const max = Number(data.top_products[0]?.revenue) || 1;
                    return (
                      <li key={p.name} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2">
                          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{i + 1}</span>
                          <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                          <span className="font-semibold tabular-nums">{formatMoney(Number(p.revenue), c)}</span>
                        </div>
                        <div className="ml-8 h-1.5 overflow-hidden rounded-full bg-brand-50">
                          <div className="h-full rounded-full bg-brand-700" style={{ width: `${Math.max(4, (Number(p.revenue) / max) * 100)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
            <Card className="flex flex-col gap-2">
              <CardTitle title="Raccourcis" />
              {can("stock.receive") ? (
                <QuickLink href={href("/stocks?action=entree")} icon={<PackagePlus aria-hidden className="size-4" />} label="Entrée de stock" />
              ) : null}
              {can("purchases.view") ? (
                <QuickLink href={href("/achats")} icon={<Truck aria-hidden className="size-4" />} label="Commandes en attente" count={data.pending_orders} />
              ) : null}
              {can("stock.transfer") && ws.branches.length > 1 ? (
                <QuickLink href={href("/stocks/transferts")} icon={<Boxes aria-hidden className="size-4" />} label="Transferts à recevoir" count={data.pending_transfers} />
              ) : null}
              {can("sales.view_own") || can("sales.view_all") ? (
                <QuickLink href={href("/ventes/historique")} icon={<ReceiptText aria-hidden className="size-4" />} label="Historique des ventes" />
              ) : null}
            </Card>
          </div>
          {data.stock.products === 0 && can("products.manage") ? (
            <EmptyState
              title="Commencez par votre catalogue"
              text="Ajoutez vos produits (ou importez un fichier CSV), puis enregistrez vos lots en stock."
              action={<ButtonLink href={href("/produits")}>Ajouter des produits</ButtonLink>}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

function Pulse({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-1.5 rounded-full bg-success" />
      {children}
    </span>
  );
}

function AlertTile({ href, label, value, tone, icon }: { href: string; label: string; value: number; tone: "red" | "amber"; icon: React.ReactNode }) {
  const active = value > 0;
  return (
    <Link href={href} className="flex flex-col gap-2 rounded-card bg-surface p-3.5 shadow-card ring-1 ring-black/[0.03] transition-colors hover:bg-brand-50/50 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-medium leading-tight text-muted sm:text-[13px]">{label}</span>
        <IconChip tone={active ? tone : "gray"}>{icon}</IconChip>
      </div>
      <span className={`text-xl font-bold leading-none tabular-nums ${active ? (tone === "red" ? "text-red-600" : "text-amber-600") : "text-ink"}`}>{value}</span>
      <span className="text-[11px] font-medium text-muted">{active ? "À traiter" : "Rien à signaler"}</span>
    </Link>
  );
}

function QuickLink({ href, icon, label, count }: { href: string; icon: React.ReactNode; label: string; count?: number }) {
  return (
    <Link href={href} className="flex min-h-12 items-center gap-3 rounded-2xl border border-line px-3 text-sm font-medium transition-colors hover:bg-brand-50/60">
      <IconChip>{icon}</IconChip>
      <span className="flex-1">{label}</span>
      {count !== undefined ? <span className="rounded-full bg-brand-700 px-2 text-xs font-bold leading-5 text-white">{count}</span> : null}
      <ChevronRight aria-hidden className="size-4 text-muted" />
    </Link>
  );
}
