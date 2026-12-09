"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, ResponsiveList, Select, SkeletonRows, Tabs, Textarea } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime, formatMoney, label, statusLabels, todayIso } from "@/lib/format";
import { OpenRegister } from "../ventes/open-register";

type SummaryRow = { currency: string; opening: number; cash_in: number; cash_out: number; expenses: number; expected: number };

export function CashView() {
  const { can } = useWorkspace();
  const [tab, setTab] = useState<"session" | "history" | "expenses">(can("cash.open_close") ? "session" : can("cash.view_all") ? "history" : "expenses");
  const options = [
    ...(can("cash.open_close") ? [{ value: "session" as const, label: "Ma caisse" }] : []),
    ...(can("cash.view_all") || can("cash.open_close") ? [{ value: "history" as const, label: "Sessions" }] : []),
    ...(can("expenses.view") || can("expenses.create") ? [{ value: "expenses" as const, label: "Dépenses" }] : []),
  ];
  return (
    <>
      <PageHeader title="Caisse et dépenses" />
      <Tabs value={tab} onChange={setTab} options={options} />
      {tab === "session" ? <MySession /> : null}
      {tab === "history" ? <Sessions /> : null}
      {tab === "expenses" ? <Expenses /> : null}
    </>
  );
}

function SummaryTable({ rows }: { rows: SummaryRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-2 pr-2 font-medium">Devise</th>
            <th className="py-2 pr-2 text-right font-medium">Fond</th>
            <th className="py-2 pr-2 text-right font-medium">Entrées</th>
            <th className="py-2 pr-2 text-right font-medium">Sorties</th>
            <th className="py-2 pr-2 text-right font-medium">Dépenses</th>
            <th className="py-2 text-right font-medium">Attendu</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {rows.map((r) => (
            <tr key={r.currency}>
              <td className="py-2 pr-2 font-medium">{r.currency}</td>
              <td className="py-2 pr-2 text-right">{formatMoney(Number(r.opening), r.currency)}</td>
              <td className="py-2 pr-2 text-right text-brand-700">{formatMoney(Number(r.cash_in), r.currency)}</td>
              <td className="py-2 pr-2 text-right text-red-700">{formatMoney(Number(r.cash_out), r.currency)}</td>
              <td className="py-2 pr-2 text-right text-red-700">{formatMoney(Number(r.expenses), r.currency)}</td>
              <td className="py-2 text-right font-bold">{formatMoney(Number(r.expected), r.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MySession() {
  const { ws, reload: reloadWs } = useWorkspace();
  const toast = useToast();
  const session = ws.open_cash_session;
  const [closing, setClosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ currency: string; expected: number; counted: number; difference: number }[] | null>(null);

  const { data, error, reload } = useAsync(async () => {
    if (!session) return null;
    return unwrap(await supabaseBrowser().rpc("cash_session_summary", { p_session_id: session.id })) as SummaryRow[];
  }, [session?.id]);

  if (result) {
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">Caisse fermée</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {result.map((r) => (
            <li key={r.currency} className="flex flex-wrap justify-between gap-2 rounded-xl bg-canvas p-3">
              <span className="font-medium">{r.currency}</span>
              <span>
                Attendu {formatMoney(Number(r.expected), r.currency)} · compté {formatMoney(Number(r.counted), r.currency)}
              </span>
              <Badge tone={Number(r.difference) === 0 ? "green" : "red"}>
                Écart {Number(r.difference) > 0 ? "+" : ""}
                {formatMoney(Number(r.difference), r.currency)}
              </Badge>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => setResult(null)}>
          Terminé
        </Button>
      </Card>
    );
  }

  if (!session) return <OpenRegister onOpened={reloadWs} />;

  async function close(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session) return;
    const f = new FormData(e.currentTarget);
    const counted: Record<string, number> = {};
    for (const r of data ?? []) counted[r.currency] = Number(f.get(`count_${r.currency}`) || 0);
    setSaving(true);
    const res = await supabaseBrowser().rpc("close_cash_session", {
      p_session_id: session.id,
      p_counted: counted,
      p_notes: String(f.get("notes") || "").trim() || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    setClosing(false);
    setResult(res.data as unknown as { currency: string; expected: number; counted: number; difference: number }[]);
    toast.success("Caisse fermée.");
    await reloadWs();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Session ouverte</h2>
        <Badge tone="green">Ouverte le {formatDateTime(session.opened_at)}</Badge>
        <span className="text-sm text-muted">{ws.branches.find((b) => b.id === session.branch_id)?.name}</span>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {data ? <SummaryTable rows={data} /> : <SkeletonRows rows={2} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void reload()}>
          Actualiser
        </Button>
        <Button variant="danger" onClick={() => setClosing(true)} disabled={!data}>
          Fermer la caisse
        </Button>
      </div>
      <Modal
        open={closing}
        onClose={() => setClosing(false)}
        title="Fermer la caisse"
        footer={
          <>
            <Button variant="secondary" onClick={() => setClosing(false)}>
              Annuler
            </Button>
            <Button type="submit" form="close-form" variant="danger" loading={saving}>
              Fermer et enregistrer
            </Button>
          </>
        }
      >
        <form id="close-form" onSubmit={close} className="flex flex-col gap-4">
          <p className="text-sm text-muted">Comptez l&apos;argent réellement présent dans le tiroir, devise par devise. L&apos;écart sera enregistré.</p>
          {data?.map((r) => (
            <Field key={r.currency} label={`Montant compté en ${r.currency}`} hint={`Attendu : ${formatMoney(Number(r.expected), r.currency)}`}>
              <Input name={`count_${r.currency}`} type="number" min={0} step={r.currency === "CDF" ? 1 : 0.01} inputMode="decimal" required />
            </Field>
          ))}
          <Field label="Commentaire">
            <Textarea name="notes" rows={2} />
          </Field>
        </form>
      </Modal>
    </Card>
  );
}

type SessionRow = {
  id: string;
  status: string;
  opened_at: string;
  closed_at: string | null;
  opened_by: string;
  branch_id: string;
  closing_notes: string | null;
  cash_registers: { name: string } | null;
  cash_session_balances: { currency: string; opening_amount: number; expected_amount: number | null; counted_amount: number | null; difference: number | null }[];
};

function Sessions() {
  const { pharmacyId, branchId } = useWorkspace();
  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    let req = supabase
      .from("cash_sessions")
      .select("id, status, opened_at, closed_at, opened_by, branch_id, closing_notes, cash_registers(name), cash_session_balances(currency, opening_amount, expected_amount, counted_amount, difference)")
      .eq("pharmacy_id", pharmacyId)
      .order("opened_at", { ascending: false })
      .limit(60);
    if (branchId) req = req.eq("branch_id", branchId);
    const rows = unwrap(await req) as unknown as SessionRow[];
    const ids = [...new Set(rows.map((r) => r.opened_by))];
    const profiles = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
    return { rows, names: new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email || "-"])) };
  }, [pharmacyId, branchId]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading && !data) return <SkeletonRows />;
  if (!data?.rows.length) return <EmptyState title="Aucune session de caisse" />;

  return (
    <ul className="flex flex-col gap-2">
      {data.rows.map((s) => (
        <li key={s.id}>
          <Card className="flex flex-col gap-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{s.cash_registers?.name}</span>
              <span className="text-muted">{data.names.get(s.opened_by)}</span>
              <Badge tone={s.status === "open" ? "green" : "gray"}>{label(statusLabels, s.status)}</Badge>
              <span className="ml-auto text-xs text-muted">
                {formatDateTime(s.opened_at)}
                {s.closed_at ? ` → ${formatDateTime(s.closed_at)}` : ""}
              </span>
            </div>
            {s.status === "closed" ? (
              <ul className="flex flex-wrap gap-2">
                {s.cash_session_balances.map((b) => (
                  <li key={b.currency}>
                    <Badge tone={Number(b.difference ?? 0) === 0 ? "green" : "red"}>
                      {b.currency} : attendu {formatMoney(Number(b.expected_amount ?? 0), b.currency)}, compté {formatMoney(Number(b.counted_amount ?? 0), b.currency)} (
                      {Number(b.difference ?? 0) > 0 ? "+" : ""}
                      {formatMoney(Number(b.difference ?? 0), b.currency)})
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : null}
            {s.closing_notes ? <p className="text-xs text-muted">{s.closing_notes}</p> : null}
          </Card>
        </li>
      ))}
    </ul>
  );
}

type Expense = { id: string; category: string; description: string; amount: number; currency: string; paid_at: string; status: string; cash_session_id: string | null; cancelled_reason: string | null };

const CATEGORIES = ["Transport", "Électricité", "Eau", "Loyer", "Salaires", "Internet et téléphone", "Fournitures", "Entretien", "Taxes", "Autre"];

function Expenses() {
  const { pharmacyId, branchId, currency, ws, canWrite } = useWorkspace();
  const toast = useToast();
  const [from, setFrom] = useState(todayIso(-30));
  const [to, setTo] = useState(todayIso());
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const currencies = [currency, ...(ws.pharmacy.secondary_currency ? [ws.pharmacy.secondary_currency] : [])];

  const { data, error, loading, reload } = useAsync(async () => {
    let req = supabaseBrowser()
      .from("expenses")
      .select("id, category, description, amount, currency, paid_at, status, cash_session_id, cancelled_reason")
      .eq("pharmacy_id", pharmacyId)
      .gte("paid_at", `${from}T00:00:00`)
      .lte("paid_at", `${to}T23:59:59.999`)
      .order("paid_at", { ascending: false })
      .limit(200);
    if (branchId) req = req.eq("branch_id", branchId);
    return unwrap(await req) as Expense[];
  }, [pharmacyId, branchId, from, to]);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    const res = await supabaseBrowser().rpc("record_expense", {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId,
      p_category: String(f.get("category")),
      p_description: String(f.get("description")).trim(),
      p_amount: Number(f.get("amount")),
      p_currency: String(f.get("currency")),
      p_from_cash: f.get("from_cash") === "on",
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Dépense enregistrée.");
    setAdding(false);
    void reload();
  }

  async function cancel(x: Expense) {
    const reason = prompt("Motif de l'annulation de cette dépense :");
    if (!reason || reason.trim().length < 3) return;
    const res = await supabaseBrowser().rpc("cancel_expense", { p_expense_id: x.id, p_reason: reason.trim() });
    if (res.error) return toast.error(res.error);
    toast.success("Dépense annulée.");
    void reload();
  }

  const total = (data ?? []).filter((x) => x.status === "recorded").reduce<Record<string, number>>((acc, x) => {
    acc[x.currency] = (acc[x.currency] ?? 0) + Number(x.amount);
    return acc;
  }, {});

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Du">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Au">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
        {canWrite("expenses.create") ? (
          <Button onClick={() => setAdding(true)} className="ml-auto">
            <Plus aria-hidden className="size-4" /> Nouvelle dépense
          </Button>
        ) : null}
      </div>
      {Object.keys(total).length ? (
        <p className="text-sm text-muted">
          Total : {Object.entries(total).map(([c, v]) => formatMoney(v, c)).join(" + ")}
        </p>
      ) : null}
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucune dépense" /> : null}
      {data && data.length > 0 ? (
        <ResponsiveList
          items={data}
          keyOf={(x) => x.id}
          columns={[
            { header: "Date", cell: (x) => formatDateTime(x.paid_at) },
            { header: "Catégorie", cell: (x) => x.category },
            { header: "Description", cell: (x) => x.description },
            { header: "Caisse", cell: (x) => (x.cash_session_id ? "Oui" : "Non") },
            {
              header: "Montant",
              cell: (x) => <span className={x.status === "cancelled" ? "text-muted line-through" : ""}>{formatMoney(Number(x.amount), x.currency)}</span>,
              align: "right",
            },
            {
              header: "",
              cell: (x) =>
                x.status === "recorded" && canWrite("expenses.create") ? (
                  <Button size="sm" variant="ghost" onClick={() => cancel(x)}>
                    Annuler
                  </Button>
                ) : x.status === "cancelled" ? (
                  <Badge tone="gray">Annulée</Badge>
                ) : null,
            },
          ]}
          renderCard={(x) => (
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{x.description}</p>
                <p className="text-xs text-muted">
                  {x.category} · {formatDateTime(x.paid_at)}
                  {x.cash_session_id ? " · payée par la caisse" : ""}
                </p>
                {x.status === "cancelled" ? <p className="text-xs text-red-700">Annulée : {x.cancelled_reason}</p> : null}
              </div>
              <div className="text-right">
                <p className={`font-semibold tabular-nums ${x.status === "cancelled" ? "text-muted line-through" : ""}`}>{formatMoney(Number(x.amount), x.currency)}</p>
                {x.status === "recorded" && canWrite("expenses.create") ? (
                  <button type="button" className="text-xs text-red-700 underline" onClick={() => cancel(x)}>
                    Annuler
                  </button>
                ) : null}
              </div>
            </div>
          )}
        />
      ) : null}
      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Nouvelle dépense"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Annuler
            </Button>
            <Button type="submit" form="expense-form" loading={saving}>
              Enregistrer
            </Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={add} className="grid gap-4 sm:grid-cols-2">
          <Field label="Catégorie">
            <Select name="category" required>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Devise">
            <Select name="currency">
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Montant">
            <Input name="amount" type="number" min={0.01} step="0.01" inputMode="decimal" required />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Input name="description" required minLength={2} maxLength={300} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="from_cash" defaultChecked={!!ws.open_cash_session} className="size-5 accent-brand-700" />
            Payée avec l&apos;argent de ma caisse ouverte
          </label>
        </form>
      </Modal>
    </>
  );
}
