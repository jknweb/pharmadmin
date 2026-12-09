"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, SkeletonRows, Textarea } from "@/components/ui";
import { ProductPicker, type PickedProduct } from "@/components/product-picker";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime, label, statusLabels } from "@/lib/format";

type Transfer = {
  id: string;
  number: string;
  status: string;
  from_branch_id: string;
  to_branch_id: string;
  created_at: string;
  received_at: string | null;
  notes: string | null;
  stock_transfer_items: { id: string; quantity: number; products: { name: string; base_unit: string } | null }[];
};

export function TransfersView() {
  const { pharmacyId, ws, canWrite } = useWorkspace();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const branchName = (id: string) => ws.branches.find((b) => b.id === id)?.name ?? "Autre succursale";

  const { data, error, loading, reload } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("stock_transfers")
      .select("id, number, status, from_branch_id, to_branch_id, created_at, received_at, notes, stock_transfer_items(id, quantity, products(name, base_unit))")
      .eq("pharmacy_id", pharmacyId)
      .order("created_at", { ascending: false })
      .limit(100);
    return unwrap(res) as unknown as Transfer[];
  }, [pharmacyId]);

  async function act(t: Transfer, action: "receive" | "cancel") {
    if (action === "cancel" && !confirm(`Annuler le transfert ${t.number} ? Le stock retournera dans la succursale d'origine.`)) return;
    setBusy(t.id);
    const res =
      action === "receive"
        ? await supabaseBrowser().rpc("receive_stock_transfer", { p_transfer_id: t.id })
        : await supabaseBrowser().rpc("cancel_stock_transfer", { p_transfer_id: t.id });
    setBusy(null);
    if (res.error) return toast.error(res.error);
    toast.success(action === "receive" ? "Transfert reçu : le stock est disponible." : "Transfert annulé.");
    void reload();
  }

  if (ws.branches.length < 2) {
    return (
      <>
        <PageHeader title="Transferts" />
        <EmptyState
          title="Une seule succursale"
          text="Les transferts déplacent du stock entre succursales. Ajoutez une succursale dans les paramètres pour les utiliser."
        />
      </>
    );
  }

  const mine = new Set(ws.branches.map((b) => b.id));

  return (
    <>
      <PageHeader
        title="Transferts entre succursales"
        description="Le stock quitte la succursale d'origine à l'envoi, lot par lot (FEFO), et arrive à la réception."
        actions={
          canWrite("stock.transfer") ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" /> Nouveau transfert
            </Button>
          ) : null
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucun transfert" /> : null}
      <div className="flex flex-col gap-2">
        {data?.map((t) => (
          <Card key={t.id} className="flex flex-col gap-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{t.number}</span>
              <Badge tone={t.status === "received" ? "green" : t.status === "sent" ? "amber" : "gray"}>{label(statusLabels, t.status)}</Badge>
              <span className="ml-auto text-xs text-muted">{formatDateTime(t.created_at)}</span>
            </div>
            <p>
              {branchName(t.from_branch_id)} → <strong>{branchName(t.to_branch_id)}</strong>
            </p>
            <ul className="text-xs text-muted">
              {t.stock_transfer_items.map((i) => (
                <li key={i.id}>
                  {i.quantity} {i.products?.base_unit} · {i.products?.name}
                </li>
              ))}
            </ul>
            {t.status === "sent" && canWrite("stock.transfer") ? (
              <div className="flex gap-2">
                {mine.has(t.to_branch_id) ? (
                  <Button size="sm" loading={busy === t.id} onClick={() => act(t, "receive")}>
                    Réceptionner
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" disabled={busy === t.id} onClick={() => act(t, "cancel")}>
                  Annuler
                </Button>
              </div>
            ) : null}
          </Card>
        ))}
      </div>
      {creating ? (
        <NewTransfer
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            void reload();
          }}
        />
      ) : null}
    </>
  );
}

function NewTransfer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { pharmacyId, branchId, ws } = useWorkspace();
  const toast = useToast();
  const [from, setFrom] = useState(branchId);
  const [to, setTo] = useState(ws.branches.find((b) => b.id !== branchId)?.id ?? "");
  const [items, setItems] = useState<{ product: PickedProduct; quantity: number }[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    const res = await supabaseBrowser().rpc("create_stock_transfer", {
      p_pharmacy_id: pharmacyId,
      p_from_branch_id: from,
      p_to_branch_id: to,
      p_items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
      p_notes: notes.trim() || undefined,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Transfert envoyé.");
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Nouveau transfert"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={submit} loading={saving} disabled={!items.length || !to || from === to || items.some((i) => !(i.quantity > 0))}>
            Envoyer le stock
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="De">
            <Select value={from} onChange={(e) => setFrom(e.target.value)}>
              {ws.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vers">
            <Select value={to} onChange={(e) => setTo(e.target.value)}>
              {ws.branches
                .filter((b) => b.id !== from)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <ProductPicker onPick={(p) => setItems((list) => (list.some((i) => i.product.id === p.id) ? list : [...list, { product: p, quantity: 1 }]))} />
        <ul className="flex flex-col gap-2">
          {items.map((i, idx) => (
            <li key={i.product.id} className="flex items-center gap-2 rounded-xl border border-line p-2 text-sm">
              <span className="flex-1">{i.product.name}</span>
              <Input
                type="number"
                min={1}
                step={1}
                value={i.quantity || ""}
                onChange={(e) => setItems((list) => list.map((x, j) => (j === idx ? { ...x, quantity: Number(e.target.value) } : x)))}
                className="w-24"
                aria-label={`Quantité de ${i.product.name}`}
              />
              <span className="w-16 text-xs text-muted">{i.product.base_unit}</span>
              <Button variant="ghost" size="sm" aria-label="Retirer" onClick={() => setItems((list) => list.filter((_, j) => j !== idx))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
        <Field label="Note">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>
    </Modal>
  );
}
