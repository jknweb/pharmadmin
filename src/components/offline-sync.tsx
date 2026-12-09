"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CloudUpload, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/toast";
import { listQueuedSales, markQueuedSaleError, removeQueuedSale, type QueuedSale } from "@/lib/offline-queue";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { errorMessage, isNetworkError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";

// Envoie les ventes enregistrées hors ligne dès que la connexion revient
export function OfflineSync() {
  const { pharmacyId, reload } = useWorkspace();
  const toast = useToast();
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setQueue(await listQueuedSales(pharmacyId));
    } catch {
      setQueue([]);
    }
  }, [pharmacyId]);

  const sync = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    setSyncing(true);
    let sent = 0;
    try {
      for (const sale of await listQueuedSales(pharmacyId)) {
        if (sale.error) continue;
        const { error } = await supabaseBrowser().rpc("create_sale", sale.params as never);
        if (!error) {
          await removeQueuedSale(sale.id);
          sent++;
        } else if (isNetworkError(error)) {
          break;
        } else {
          await markQueuedSaleError(sale, errorMessage(error));
        }
      }
    } finally {
      busy.current = false;
      setSyncing(false);
      await refresh();
      if (sent > 0) {
        toast.success(`${sent} vente${sent > 1 ? "s" : ""} hors ligne envoyée${sent > 1 ? "s" : ""}.`);
        void reload();
      }
    }
  }, [pharmacyId, refresh, reload, toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().then(sync);
    const onQueue = () => void refresh();
    const onOnline = () => void sync();
    window.addEventListener("pharmagest:queue", onQueue);
    window.addEventListener("online", onOnline);
    const timer = setInterval(() => void sync(), 60_000);
    return () => {
      window.removeEventListener("pharmagest:queue", onQueue);
      window.removeEventListener("online", onOnline);
      clearInterval(timer);
    };
  }, [refresh, sync]);

  if (queue.length === 0) return null;
  const failed = queue.filter((q) => q.error).length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-40 flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6 ${
          failed ? "bg-red-700" : "bg-amber-600"
        }`}
      >
        <CloudUpload aria-hidden className="size-4" />
        {queue.length} vente{queue.length > 1 ? "s" : ""} en attente
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Ventes hors ligne"
        footer={
          <Button onClick={() => void sync()} loading={syncing}>
            Envoyer maintenant
          </Button>
        }
      >
        <p className="mb-3 text-sm text-muted">
          Ces ventes sont gardées chiffrées sur cet appareil. Elles seront enregistrées par le serveur, qui revérifie les prix et le stock.
        </p>
        <ul className="flex flex-col gap-2">
          {queue.map((q) => (
            <li key={q.id} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
              <div className="flex-1">
                <p className="font-medium">{q.label}</p>
                <p className="text-xs text-muted">{formatDateTime(q.createdAt)}</p>
                {q.error ? <p className="mt-1 text-xs text-red-700">Refusée : {q.error}</p> : null}
              </div>
              {q.error ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Supprimer cette vente"
                  onClick={async () => {
                    await removeQueuedSale(q.id);
                    await refresh();
                  }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
