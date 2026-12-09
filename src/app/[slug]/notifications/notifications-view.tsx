"use client";

import { useState } from "react";
import { AlertTriangle, Bell, CheckCheck, Info, RefreshCw, CircleCheck } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Button, EmptyState, ErrorBox, PageHeader, SkeletonRows, cx } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDateTime } from "@/lib/format";

type Notification = { id: string; title: string; body: string | null; severity: string; created_at: string; type: string; notification_reads: { user_id: string }[] };

const icons = { critical: AlertTriangle, warning: AlertTriangle, success: CircleCheck, info: Info } as const;

export function NotificationsView() {
  const { pharmacyId, reload: reloadWs } = useWorkspace();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const { data: claims } = await supabase.auth.getClaims();
    const uid = claims?.claims?.sub;
    const res = await supabase
      .from("notifications")
      .select("id, title, body, severity, created_at, type, notification_reads(user_id)")
      .eq("pharmacy_id", pharmacyId)
      .order("created_at", { ascending: false })
      .limit(100);
    const rows = unwrap(res) as unknown as Notification[];
    return rows.map((n) => ({ ...n, read: n.notification_reads.some((r) => r.user_id === uid) }));
  }, [pharmacyId]);

  async function markAll(ids?: string[]) {
    const res = await supabaseBrowser().rpc("mark_notifications_read", { p_pharmacy_id: pharmacyId, p_ids: ids });
    if (res.error) return toast.error(res.error);
    await Promise.all([reload(), reloadWs()]);
  }

  async function refresh() {
    setBusy(true);
    const res = await supabaseBrowser().rpc("refresh_notifications", { p_pharmacy_id: pharmacyId });
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success(res.data ? `${res.data} nouvelle(s) alerte(s).` : "Aucune nouvelle alerte.");
    await Promise.all([reload(), reloadWs()]);
  }

  const unread = data?.filter((n) => !n.read).length ?? 0;

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Alertes de stock, de péremption, de caisse et d'abonnement. Vérification automatique chaque matin."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={busy}>
              <RefreshCw aria-hidden className="size-4" /> Vérifier maintenant
            </Button>
            {unread ? (
              <Button variant="secondary" onClick={() => markAll()}>
                <CheckCheck aria-hidden className="size-4" /> Tout marquer comme lu
              </Button>
            ) : null}
          </>
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.length === 0 ? <EmptyState title="Aucune notification" /> : null}
      <ul className="flex flex-col gap-2">
        {data?.map((n) => {
          const Icon = icons[n.severity as keyof typeof icons] ?? Bell;
          return (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => (!n.read ? markAll([n.id]) : undefined)}
                className={cx("flex w-full gap-3 rounded-2xl border p-4 text-left", n.read ? "border-line bg-surface" : "border-brand-200 bg-brand-50")}
              >
                <Icon
                  aria-hidden
                  className={cx(
                    "mt-0.5 size-5 shrink-0",
                    n.severity === "critical" ? "text-red-600" : n.severity === "warning" ? "text-amber-600" : n.severity === "success" ? "text-brand-600" : "text-sky-600",
                  )}
                />
                <span className="flex-1">
                  <span className="block font-medium">{n.title}</span>
                  {n.body ? <span className="block text-sm text-muted">{n.body}</span> : null}
                  <span className="mt-1 block text-xs text-muted">{formatDateTime(n.created_at)}</span>
                </span>
                {!n.read ? <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-brand-600" aria-label="Non lue" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
