"use client";

import { useState } from "react";
import { ClipboardCheck, Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Modal, PageHeader, SkeletonRows } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatDateTime, label, statusLabels } from "@/lib/format";

type Session = { id: string; number: string; status: string; branch_id: string; started_at: string; closed_at: string | null; notes: string | null };

export function InventoryView() {
  const { pharmacyId, branchId, ws, canWrite } = useWorkspace();
  const toast = useToast();
  const [open, setOpen] = useState<Session | null>(null);
  const [starting, setStarting] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("inventory_sessions")
      .select("id, number, status, branch_id, started_at, closed_at, notes")
      .eq("pharmacy_id", pharmacyId)
      .order("started_at", { ascending: false })
      .limit(50);
    return unwrap(res) as Session[];
  }, [pharmacyId]);

  async function start() {
    if (!confirm("Démarrer un inventaire ? Les quantités attendues de chaque lot en stock seront figées maintenant.")) return;
    setStarting(true);
    const res = await supabaseBrowser().rpc("start_inventory", { p_pharmacy_id: pharmacyId, p_branch_id: branchId });
    setStarting(false);
    if (res.error) return toast.error(res.error);
    toast.success("Inventaire démarré.");
    await reload();
  }

  const branchName = (id: string) => ws.branches.find((b) => b.id === id)?.name ?? "";

  return (
    <>
      <PageHeader
        title="Inventaires"
        description="Comptez chaque lot, justifiez les écarts, puis validez : le stock est corrigé et tracé."
        actions={
          canWrite("inventory.manage") ? (
            <Button onClick={start} loading={starting}>
              <ClipboardCheck aria-hidden className="size-4" /> Démarrer un inventaire
            </Button>
          ) : null
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucun inventaire" /> : null}
      <div className="flex flex-col gap-2">
        {data?.map((s) => (
          <button key={s.id} type="button" onClick={() => setOpen(s)} className="text-left">
            <Card className="flex items-center gap-3 text-sm hover:bg-canvas">
              <div className="flex-1">
                <p className="font-semibold">
                  {s.number} <span className="font-normal text-muted">· {branchName(s.branch_id)}</span>
                </p>
                <p className="text-xs text-muted">
                  Démarré le {formatDateTime(s.started_at)}
                  {s.closed_at ? ` · clos le ${formatDate(s.closed_at)}` : ""}
                </p>
              </div>
              <Badge tone={s.status === "open" ? "amber" : s.status === "closed" ? "green" : "gray"}>
                {s.status === "open" ? "En cours" : label(statusLabels, s.status === "closed" ? "completed" : s.status)}
              </Badge>
            </Card>
          </button>
        ))}
      </div>
      {open ? (
        <InventorySheet
          session={open}
          onClose={() => setOpen(null)}
          onChanged={() => {
            void reload();
          }}
        />
      ) : null}
    </>
  );
}

type Item = {
  id: string;
  expected_quantity: number;
  counted_quantity: number | null;
  difference: number | null;
  justification: string | null;
  products: { name: string; base_unit: string } | null;
  product_batches: { batch_number: string; expires_on: string } | null;
};

function InventorySheet({ session, onClose, onChanged }: { session: Session; onClose: () => void; onChanged: () => void }) {
  const { canWrite } = useWorkspace();
  const toast = useToast();
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const editable = session.status === "open" && canWrite("inventory.manage");

  const { data, error, reload } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("inventory_items")
      .select("id, expected_quantity, counted_quantity, difference, justification, products(name, base_unit), product_batches(batch_number, expires_on)")
      .eq("session_id", session.id)
      .order("id");
    const rows = unwrap(res) as unknown as Item[];
    return rows.sort((a, b) => (a.products?.name ?? "").localeCompare(b.products?.name ?? ""));
  }, [session.id]);

  async function save(item: Item, counted: number, justification: string) {
    const res = await supabaseBrowser().rpc("record_inventory_count", {
      p_item_id: item.id,
      p_counted: counted,
      p_justification: justification || undefined,
    });
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    await reload();
    return true;
  }

  async function finish(action: "close" | "cancel") {
    const msg =
      action === "close"
        ? "Valider l'inventaire ? Les écarts comptés seront appliqués au stock. Les lots non comptés restent inchangés."
        : "Annuler cet inventaire ? Aucun stock ne sera modifié.";
    if (!confirm(msg)) return;
    setBusy(true);
    const res =
      action === "close"
        ? await supabaseBrowser().rpc("close_inventory", { p_session_id: session.id })
        : await supabaseBrowser().rpc("cancel_inventory", { p_session_id: session.id });
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success(action === "close" ? "Inventaire validé, stock corrigé." : "Inventaire annulé.");
    onChanged();
    onClose();
  }

  const items = (data ?? []).filter((i) => !filter || i.products?.name.toLowerCase().includes(filter.toLowerCase()));
  const counted = data?.filter((i) => i.counted_quantity !== null).length ?? 0;
  const gaps = data?.filter((i) => (i.difference ?? 0) !== 0).length ?? 0;

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Inventaire ${session.number}`}
      footer={
        session.status === "open" ? (
          <>
            {canWrite("inventory.manage") ? (
              <Button variant="ghost" onClick={() => finish("cancel")} disabled={busy}>
                Annuler l&apos;inventaire
              </Button>
            ) : null}
            {canWrite("inventory.validate") ? (
              <Button onClick={() => finish("close")} loading={busy} disabled={counted === 0}>
                Valider ({counted} lot(s) compté(s))
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      <p className="mb-3 text-sm text-muted">
        {counted}/{data?.length ?? 0} lots comptés · {gaps} écart(s). Un écart doit être justifié.
      </p>
      <div className="relative mb-3">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer par produit" className="pl-9" />
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <CountRow key={i.id} item={i} editable={editable} onSave={save} />
        ))}
      </ul>
    </Modal>
  );
}

function CountRow({ item, editable, onSave }: { item: Item; editable: boolean; onSave: (i: Item, c: number, j: string) => Promise<boolean> }) {
  const [counted, setCounted] = useState(item.counted_quantity === null ? "" : String(item.counted_quantity));
  const [justification, setJustification] = useState(item.justification ?? "");
  const [saving, setSaving] = useState(false);
  const diff = counted === "" ? null : Number(counted) - item.expected_quantity;
  const dirty = counted !== (item.counted_quantity === null ? "" : String(item.counted_quantity)) || justification !== (item.justification ?? "");

  return (
    <li className="rounded-xl border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{item.products?.name}</span>
        <span className="text-xs text-muted">
          lot {item.product_batches?.batch_number} · exp. {formatDate(item.product_batches?.expires_on)}
        </span>
        <span className="ml-auto text-xs">
          Attendu : <strong>{item.expected_quantity}</strong> {item.products?.base_unit}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          value={counted}
          disabled={!editable}
          onChange={(e) => setCounted(e.target.value)}
          className="w-28"
          aria-label="Quantité comptée"
          placeholder="Compté"
        />
        {diff !== null && diff !== 0 ? <Badge tone="red">{diff > 0 ? `+${diff}` : diff}</Badge> : null}
        {diff === 0 ? <Badge tone="green">Conforme</Badge> : null}
        {diff !== null && diff !== 0 ? (
          <Input value={justification} disabled={!editable} onChange={(e) => setJustification(e.target.value)} placeholder="Justification de l'écart" className="min-w-40 flex-1" />
        ) : null}
        {editable && dirty && counted !== "" ? (
          <Button
            size="sm"
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await onSave(item, Number(counted), justification.trim());
              setSaving(false);
            }}
          >
            Enregistrer
          </Button>
        ) : null}
      </div>
    </li>
  );
}
