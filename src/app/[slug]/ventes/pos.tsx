"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { History, Minus, Plus, Search, ShoppingCart, Trash2, UserRound, Wallet, X } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, ButtonLink, cx, EmptyState, Field, Input, Modal, Select } from "@/components/ui";
import { BarcodeScanner, ScanButton } from "@/components/barcode-scanner";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced } from "@/lib/hooks/use-async";
import { errorMessage, isNetworkError } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { toCents, fromCents } from "@/lib/domain/money";
import { enqueueSale } from "@/lib/offline-queue";
import { OpenRegister } from "./open-register";
import { ReceiptModal, type ReceiptData } from "./receipt";

type Unit = { id: string; name: string; factor: number; sale_price: number; barcode: string | null; is_default: boolean };
type PosProduct = {
  product_id: string;
  name: string;
  generic_name: string | null;
  dosage: string | null;
  dosage_form: string | null;
  barcode: string | null;
  base_unit: string;
  sale_price: number;
  requires_prescription: boolean;
  available: number;
  next_expiry: string | null;
  units: Unit[];
};
type Line = { key: string; product: PosProduct; unitId: string | null; quantity: number; discount: number };
type Method = { id: string; name: string; kind: string; currency: string | null; code: string };
type PaymentInput = { key: string; methodId: string; currency: string; amount: string; reference: string };

const CACHE_LIMIT = 400;

function cacheKey(pharmacyId: string, branchId: string) {
  return `pharmagest:pos:${pharmacyId}:${branchId}`;
}

function readCache(key: string): PosProduct[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as PosProduct[];
  } catch {
    return [];
  }
}

function writeCache(key: string, products: PosProduct[]) {
  const map = new Map(readCache(key).map((p) => [p.product_id, p]));
  products.forEach((p) => map.set(p.product_id, p));
  try {
    localStorage.setItem(key, JSON.stringify([...map.values()].slice(-CACHE_LIMIT)));
  } catch {
    // Stockage plein : le cache hors ligne est facultatif
  }
}

function linePrice(line: Line): { unitName: string; unitPrice: number; factor: number } {
  const unit = line.unitId ? line.product.units.find((u) => u.id === line.unitId) : null;
  return unit
    ? { unitName: unit.name, unitPrice: Number(unit.sale_price), factor: unit.factor }
    : { unitName: line.product.base_unit, unitPrice: Number(line.product.sale_price), factor: 1 };
}

function lineTotal(line: Line): number {
  const { unitPrice } = linePrice(line);
  return fromCents(toCents(unitPrice) * line.quantity - toCents(line.discount));
}

export function PointOfSale() {
  const { ws, pharmacyId, branchId, setBranchId, currency, can, canWrite, href, reload: reloadWs } = useWorkspace();
  const session = ws.open_cash_session;

  if (!can("sales.create")) {
    return <EmptyState title="Accès réservé" text="Votre rôle ne permet pas d'encaisser des ventes." />;
  }
  if (!session) {
    return <OpenRegister onOpened={reloadWs} />;
  }
  if (session.branch_id !== branchId) {
    const name = ws.branches.find((b) => b.id === session.branch_id)?.name ?? "une autre succursale";
    return (
      <EmptyState
        title="Votre caisse est ouverte ailleurs"
        text={`Votre session de caisse est ouverte sur ${name}. Passez sur cette succursale pour vendre, ou fermez la caisse.`}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => setBranchId(session.branch_id)}>Aller sur {name}</Button>
            <ButtonLink href={href("/caisse")} variant="secondary">
              Gérer la caisse
            </ButtonLink>
          </div>
        }
      />
    );
  }
  return <PosScreen key={branchId} pharmacyId={pharmacyId} branchId={branchId} currency={currency} canDiscount={canWrite("sales.discount")} />;
}

function PosScreen({ pharmacyId, branchId, currency, canDiscount }: { pharmacyId: string; branchId: string; currency: string; canDiscount: boolean }) {
  const { href, can } = useWorkspace();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [scanning, setScanning] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const q = useDebounced(query.trim(), 200);
  const key = cacheKey(pharmacyId, branchId);

  const { data: results, loading } = useAsync(async () => {
    try {
      const res = await supabaseBrowser().rpc("pos_search_products", { p_pharmacy_id: pharmacyId, p_branch_id: branchId, p_query: q, p_limit: 24 });
      if (res.error) throw res.error;
      const rows = res.data as unknown as PosProduct[];
      writeCache(key, rows);
      return { rows, offline: false };
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      const needle = q.toLowerCase();
      const rows = readCache(key).filter(
        (p) =>
          !needle ||
          p.name.toLowerCase().includes(needle) ||
          (p.generic_name ?? "").toLowerCase().includes(needle) ||
          p.barcode === q ||
          p.units.some((u) => u.barcode === q),
      );
      return { rows: rows.slice(0, 24), offline: true };
    }
  }, [pharmacyId, branchId, q]);

  const addProduct = useCallback(
    (p: PosProduct, scannedCode?: string) => {
      if (p.available <= 0) {
        toast.error(`${p.name} : aucun stock vendable dans cette succursale.`);
        return;
      }
      const scannedUnit = scannedCode ? p.units.find((u) => u.barcode === scannedCode) : undefined;
      const unitId = scannedUnit?.id ?? p.units.find((u) => u.is_default)?.id ?? null;
      setLines((list) => {
        const existing = list.find((l) => l.product.product_id === p.product_id && l.unitId === unitId);
        if (existing) return list.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
        return [...list, { key: crypto.randomUUID(), product: p, unitId, quantity: 1, discount: 0 }];
      });
      setQuery("");
      searchRef.current?.focus();
    },
    [toast],
  );

  const onDetected = useCallback(
    async (code: string) => {
      setScanning(false);
      const res = await supabaseBrowser().rpc("pos_search_products", { p_pharmacy_id: pharmacyId, p_branch_id: branchId, p_query: code, p_limit: 5 });
      const rows = (res.data ?? []) as unknown as PosProduct[];
      const match = rows.find((p) => p.barcode === code || p.units.some((u) => u.barcode === code));
      if (match) addProduct(match, code);
      else {
        setQuery(code);
        toast.error(`Aucun produit avec le code ${code}.`);
      }
    },
    [addProduct, branchId, pharmacyId, toast],
  );

  // Entrée sur le champ : ajout direct si un code-barres correspond (douchette)
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const code = query.trim();
    const exact = results?.rows.find((p) => p.barcode === code || p.units.some((u) => u.barcode === code));
    if (exact) addProduct(exact, code);
    else if (results?.rows.length === 1) addProduct(results.rows[0]);
    else if (code) void onDetected(code);
  }

  const total = useMemo(() => fromCents(lines.reduce((s, l) => s + toCents(lineTotal(l)), 0)), [lines]);
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  const update = (key: string, patch: Partial<Line>) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLines((list) => list.filter((l) => l.key !== key));

  const cart = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 pb-2">
        <h2 className="font-semibold">
          Panier {count > 0 ? <span className="text-muted">({count})</span> : null}
        </h2>
        {lines.length ? (
          <Button variant="ghost" size="sm" onClick={() => setLines([])}>
            Vider
          </Button>
        ) : null}
      </div>
      {lines.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Recherchez ou scannez un produit pour commencer.</p>
      ) : (
        <ul className="flex flex-1 flex-col gap-2 overflow-y-auto">
          {lines.map((l) => {
            const { unitPrice, factor } = linePrice(l);
            const over = l.quantity * factor > l.product.available;
            return (
              <li key={l.key} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {l.product.name} {l.product.dosage ? <span className="text-muted">{l.product.dosage}</span> : null}
                    </p>
                    <p className="text-xs text-muted">{formatMoney(unitPrice, currency)} l&apos;unité</p>
                  </div>
                  <button type="button" onClick={() => remove(l.key)} className="grid size-9 place-items-center rounded-full hover:bg-canvas" aria-label={`Retirer ${l.product.name}`}>
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-xl ring-1 ring-line">
                    <button
                      type="button"
                      className="grid size-10 place-items-center"
                      aria-label="Diminuer"
                      onClick={() => (l.quantity > 1 ? update(l.key, { quantity: l.quantity - 1 }) : remove(l.key))}
                    >
                      <Minus aria-hidden className="size-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={l.quantity}
                      onChange={(e) => update(l.key, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                      className="w-12 bg-transparent text-center font-semibold tabular-nums"
                      aria-label="Quantité"
                    />
                    <button type="button" className="grid size-10 place-items-center" aria-label="Augmenter" onClick={() => update(l.key, { quantity: l.quantity + 1 })}>
                      <Plus aria-hidden className="size-4" />
                    </button>
                  </div>
                  {l.product.units.length > 0 ? (
                    <select
                      value={l.unitId ?? ""}
                      onChange={(e) => update(l.key, { unitId: e.target.value || null })}
                      className="min-h-10 rounded-xl border border-line bg-surface px-2 text-sm"
                      aria-label="Conditionnement"
                    >
                      <option value="">{l.product.base_unit}</option>
                      {l.product.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.factor})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-muted">{l.product.base_unit}</span>
                  )}
                  <span className="ml-auto font-semibold tabular-nums">{formatMoney(lineTotal(l), currency)}</span>
                </div>
                {canDiscount ? (
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                    Remise ({currency})
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      inputMode="decimal"
                      value={l.discount || ""}
                      onChange={(e) => update(l.key, { discount: Math.max(0, Number(e.target.value) || 0) })}
                      className="h-8 w-24 rounded-lg border border-line px-2 text-sm text-ink"
                    />
                  </label>
                ) : null}
                {over ? <p className="mt-1 text-xs text-red-700">Stock vendable : {l.product.available} {l.product.base_unit}(s) seulement.</p> : null}
                {l.product.requires_prescription ? (
                  <Badge tone="blue" className="mt-1">
                    Sur ordonnance
                  </Badge>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 border-t border-line pt-3">
        <p className="flex items-center justify-between text-lg font-bold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(total, currency)}</span>
        </p>
        <Button size="lg" className="mt-3 w-full" disabled={!lines.length || total < 0} onClick={() => setCheckout(true)}>
          <Wallet aria-hidden className="size-5" /> Encaisser
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Vente</h1>
        <div className="flex gap-2">
          {can("sales.view_own") || can("sales.view_all") ? (
            <ButtonLink href={href("/ventes/historique")} variant="secondary" className="min-h-9 px-3">
              <History aria-hidden className="size-4" /> <span className="hidden sm:inline">Historique</span>
            </ButtonLink>
          ) : null}
          <ButtonLink href={href("/caisse")} variant="secondary" className="min-h-9 px-3">
            <Wallet aria-hidden className="size-4" /> <span className="hidden sm:inline">Caisse</span>
          </ButtonLink>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className="flex min-w-0 flex-col gap-3">
          <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 flex gap-2 bg-canvas px-4 py-1 md:static md:mx-0 md:px-0">
            <div className="relative flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKey}
                placeholder="Nom, DCI ou code-barres"
                className="pl-9"
                aria-label="Rechercher un produit"
                autoComplete="off"
              />
            </div>
            <ScanButton onClick={() => setScanning(true)} />
          </div>
          {results?.offline ? <p className="text-xs text-amber-800">Hors ligne : recherche dans les produits déjà consultés sur cet appareil.</p> : null}
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {results?.rows.map((p) => (
              <li key={p.product_id}>
                <button
                  type="button"
                  onClick={() => addProduct(p)}
                  disabled={p.available <= 0}
                  className={cx(
                    "flex w-full flex-col gap-1 rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] p-3 text-left transition-colors",
                    p.available > 0 ? "hover:ring-brand-300 active:bg-brand-50" : "opacity-60",
                  )}
                >
                  <span className="font-medium leading-tight">
                    {p.name} {p.dosage ? <span className="text-muted">{p.dosage}</span> : null}
                  </span>
                  <span className="text-xs text-muted">{[p.generic_name, p.dosage_form].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-semibold tabular-nums">{formatMoney(Number(p.sale_price), currency)}</span>
                    <Badge tone={p.available <= 0 ? "red" : "green"}>
                      {p.available <= 0 ? "Rupture" : `${p.available} ${p.base_unit}`}
                    </Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {results && results.rows.length === 0 && !loading ? (
            <EmptyState
              title="Aucun produit"
              text={q ? "Aucun produit ne correspond à cette recherche." : "Le catalogue est vide. Ajoutez des produits et du stock pour vendre."}
            />
          ) : null}
        </section>

        <aside className="hidden h-[calc(100dvh-8rem)] rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] p-4 lg:sticky lg:top-20 lg:block">{cart}</aside>
      </div>

      {/* Barre panier sur mobile et tablette */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 px-4 pb-2 md:bottom-4 md:left-64 lg:hidden">
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-brand-700 px-4 text-white shadow-lg"
        >
          <ShoppingCart aria-hidden className="size-5" />
          <span className="flex-1 text-left font-medium">{count ? `${count} article(s)` : "Panier vide"}</span>
          <span className="text-lg font-bold tabular-nums">{formatMoney(total, currency)}</span>
        </button>
      </div>
      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Panier">
        <div className="min-h-[50dvh]">{cart}</div>
      </Modal>

      {checkout ? (
        <Checkout
          lines={lines}
          total={total}
          onClose={() => setCheckout(false)}
          onDone={(r) => {
            setCheckout(false);
            setCartOpen(false);
            setLines([]);
            setReceipt(r);
          }}
        />
      ) : null}
      <ReceiptModal receipt={receipt} title={receipt?.offline ? "Vente gardée hors ligne" : "Vente enregistrée"} onClose={() => setReceipt(null)} />
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onDetected={onDetected} />
    </>
  );
}

function Checkout({ lines, total, onClose, onDone }: { lines: Line[]; total: number; onClose: () => void; onDone: (r: ReceiptData) => void }) {
  const { ws, pharmacyId, branchId, currency, can } = useWorkspace();
  const toast = useToast();
  const requestId = useRef(crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const secondary = ws.pharmacy.secondary_currency;

  const { data } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [methods, rates, customers] = await Promise.all([
      supabase.from("payment_methods").select("id, name, kind, currency, code").eq("pharmacy_id", pharmacyId).eq("is_active", true).order("sort_order"),
      supabase.from("exchange_rates").select("to_currency, rate, effective_at").eq("pharmacy_id", pharmacyId).eq("from_currency", currency).order("effective_at", { ascending: false }).limit(20),
      can("customers.view")
        ? supabase.from("customers").select("id, name, phone").eq("pharmacy_id", pharmacyId).eq("status", "active").order("name").limit(500)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const rateMap: Record<string, number> = { [currency]: 1 };
    for (const r of rates.data ?? []) if (!(r.to_currency in rateMap)) rateMap[r.to_currency] = Number(r.rate);
    return { methods: (methods.data ?? []) as Method[], rates: rateMap, customers: (customers.data ?? []) as { id: string; name: string; phone: string | null }[] };
  }, [pharmacyId, currency]);

  const methods = data?.methods ?? [];
  const rates = data?.rates ?? { [currency]: 1 };
  const defaultMethod = methods.find((m) => m.kind === "cash" && m.currency === currency) ?? methods[0];
  const [payments, setPayments] = useState<PaymentInput[]>([]);
  const effective: PaymentInput[] =
    payments.length || !defaultMethod ? payments : [{ key: "p0", methodId: defaultMethod.id, currency: defaultMethod.currency ?? currency, amount: "", reference: "" }];

  const toBase = (amount: number, cur: string) => (rates[cur] ? amount / rates[cur] : NaN);
  const paidBase = effective.reduce((s, p) => s + (Number(p.amount) > 0 ? toBase(Number(p.amount), p.currency) : 0), 0);
  const remaining = Math.round((total - paidBase) * 100) / 100;
  const missingRate = effective.some((p) => !rates[p.currency]);
  const hasCredit = effective.some((p) => methods.find((m) => m.id === p.methodId)?.kind === "customer_credit");

  const setPayment = (key: string, patch: Partial<PaymentInput>) => setPayments(effective.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  function amountIn(cur: string, base: number) {
    const v = base * (rates[cur] ?? NaN);
    return cur === "CDF" ? Math.ceil(v) : Math.round(v * 100) / 100;
  }

  async function confirm() {
    const valid = effective.filter((p) => Number(p.amount) > 0);
    if (!valid.length) return toast.error("Indiquez le montant reçu.");
    if (remaining > 0.01) return toast.error("Le montant reçu est inférieur au total.");
    const params = {
      p_pharmacy_id: pharmacyId,
      p_branch_id: branchId,
      p_client_request_id: requestId.current,
      p_items: lines.map((l) => ({ product_id: l.product.product_id, quantity: l.quantity, unit_id: l.unitId ?? undefined, discount: l.discount || undefined })),
      p_payments: valid.map((p) => ({ method_id: p.methodId, amount: Number(p.amount), currency: p.currency, reference: p.reference.trim() || undefined })),
      p_customer_id: customerId || undefined,
    };
    const paymentLabels = valid.map((p) => ({ label: methods.find((m) => m.id === p.methodId)?.name ?? "Paiement", amount: Number(p.amount), currency: p.currency }));
    const localLines = lines.map((l) => {
      const { unitName, unitPrice } = linePrice(l);
      return { name: l.product.name, quantity: l.quantity, unit: unitName, unit_price: unitPrice, discount: l.discount, total: lineTotal(l) };
    });
    const customer = data?.customers.find((c) => c.id === customerId)?.name ?? null;
    setSaving(true);
    try {
      const res = await supabaseBrowser().rpc("create_sale", params);
      if (res.error) throw res.error;
      const r = res.data as { number: string; total: number; change_amount: number | null; change_currency: string | null; currency: string; lines: ReceiptData["lines"] };
      onDone({
        number: r.number,
        date: new Date().toISOString(),
        currency: r.currency,
        lines: r.lines ?? localLines,
        total: Number(r.total),
        payments: paymentLabels,
        change: r.change_amount ? { amount: Number(r.change_amount), currency: r.change_currency ?? currency } : null,
        customer,
      });
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueSale({
          id: requestId.current,
          createdAt: new Date().toISOString(),
          pharmacyId,
          label: `${lines.length} article(s), ${formatMoney(total, currency)}`,
          params,
        });
        onDone({ number: "", date: new Date().toISOString(), currency, lines: localLines, total, payments: paymentLabels, customer, offline: true });
      } else {
        toast.error(errorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Encaissement"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Retour
          </Button>
          <Button size="lg" onClick={confirm} loading={saving} disabled={!data || missingRate || remaining > 0.01 || (hasCredit && !customerId)}>
            Valider la vente
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl bg-brand-50 p-4 text-center">
          <p className="text-sm text-brand-800">Total à payer</p>
          <p className="text-3xl font-bold tabular-nums text-brand-900">{formatMoney(total, currency)}</p>
          {secondary && rates[secondary] ? (
            <p className="text-sm text-brand-800">
              soit {formatMoney(amountIn(secondary, total), secondary)} (taux {rates[secondary]})
            </p>
          ) : null}
        </div>

        {effective.map((p, idx) => {
          const method = methods.find((m) => m.id === p.methodId);
          const currencies = [currency, ...(secondary ? [secondary] : [])];
          return (
            <div key={p.key} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
              <div className="flex gap-2">
                <Select
                  value={p.methodId}
                  onChange={(e) => {
                    const m = methods.find((x) => x.id === e.target.value);
                    setPayment(p.key, { methodId: e.target.value, currency: m?.currency ?? p.currency });
                  }}
                  aria-label="Mode de paiement"
                >
                  {methods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
                {method && !method.currency ? (
                  <Select value={p.currency} onChange={(e) => setPayment(p.key, { currency: e.target.value })} className="w-24" aria-label="Devise">
                    {currencies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                ) : null}
                {effective.length > 1 ? (
                  <Button variant="ghost" aria-label="Retirer ce paiement" onClick={() => setPayments(effective.filter((x) => x.key !== p.key))}>
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={p.currency === "CDF" ? 1 : 0.01}
                  value={p.amount}
                  onChange={(e) => setPayment(p.key, { amount: e.target.value })}
                  placeholder={`Montant reçu (${p.currency})`}
                  aria-label={`Montant en ${p.currency}`}
                  autoFocus={idx === 0}
                  className="text-lg font-semibold"
                />
                <Button
                  variant="soft"
                  disabled={!rates[p.currency]}
                  onClick={() => {
                    const others = effective.filter((x) => x.key !== p.key).reduce((s, x) => s + (Number(x.amount) > 0 ? toBase(Number(x.amount), x.currency) : 0), 0);
                    setPayment(p.key, { amount: String(amountIn(p.currency, Math.max(0, total - others))) });
                  }}
                >
                  Exact
                </Button>
              </div>
              {!rates[p.currency] ? <p className="text-xs text-red-700">Aucun taux de change {currency} → {p.currency} n&apos;est défini (Paramètres).</p> : null}
              {method && method.kind !== "cash" && method.kind !== "customer_credit" ? (
                <Input value={p.reference} onChange={(e) => setPayment(p.key, { reference: e.target.value })} placeholder="Référence de la transaction" />
              ) : null}
            </div>
          );
        })}
        {methods.length > 1 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const m = methods.find((x) => !effective.some((p) => p.methodId === x.id)) ?? methods[0];
              setPayments([...effective, { key: crypto.randomUUID(), methodId: m.id, currency: m.currency ?? currency, amount: "", reference: "" }]);
            }}
          >
            <Plus aria-hidden className="size-4" /> Paiement mixte
          </Button>
        ) : null}

        {can("customers.view") ? (
          <Field label="Client" hint={hasCredit ? "Obligatoire pour une vente à crédit" : "Facultatif"}>
            <div className="flex items-center gap-2">
              <UserRound aria-hidden className="size-5 text-muted" />
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Client de passage</option>
                {data?.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ""}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
        ) : null}

        <div className="rounded-2xl bg-canvas p-3 text-sm">
          {remaining > 0.01 ? (
            <p className="flex justify-between font-semibold text-red-700">
              <span>Reste à payer</span>
              <span>{formatMoney(remaining, currency)}</span>
            </p>
          ) : (
            <p className="flex justify-between font-semibold text-brand-800">
              <span>Monnaie à rendre</span>
              <span>
                {formatMoney(Math.max(0, -remaining), currency)}
                {secondary && rates[secondary] && -remaining > 0 ? ` · ${formatMoney(amountIn(secondary, -remaining), secondary)}` : ""}
              </span>
            </p>
          )}
          <p className="mt-1 text-xs text-muted">Le serveur recalcule les prix, les remises et la monnaie avant d&apos;enregistrer.</p>
        </div>
      </div>
    </Modal>
  );
}
