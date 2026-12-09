"use client";

import { useState } from "react";
import { Wallet } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Button, Card, EmptyState, Field, Input, Select } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";

export function OpenRegister({ onOpened }: { onOpened: () => Promise<void> | void }) {
  const { ws, pharmacyId, branchId, currency, canWrite } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const currencies = [currency, ...(ws.pharmacy.secondary_currency ? [ws.pharmacy.secondary_currency] : [])];

  const { data } = useAsync(async () => {
    const res = await supabaseBrowser()
      .from("cash_registers")
      .select("id, name, status")
      .eq("pharmacy_id", pharmacyId)
      .eq("branch_id", branchId)
      .eq("status", "active")
      .order("name");
    return unwrap(res);
  }, [pharmacyId, branchId]);

  if (!canWrite("cash.open_close")) {
    return <EmptyState title="Caisse fermée" text="Votre caisse doit être ouverte pour vendre, et votre rôle ne permet pas de l'ouvrir. Contactez votre responsable." />;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const opening: Record<string, number> = {};
    for (const c of currencies) opening[c] = Number(f.get(`open_${c}`) || 0);
    setSaving(true);
    const res = await supabaseBrowser().rpc("open_cash_session", { p_register_id: String(f.get("register")), p_opening: opening });
    if (res.error) {
      setSaving(false);
      return toast.error(res.error);
    }
    toast.success("Caisse ouverte. Bonnes ventes !");
    await onOpened();
    setSaving(false);
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Wallet aria-hidden className="size-6" />
          </span>
          <div>
            <h1 className="text-lg font-bold">Ouvrir la caisse</h1>
            <p className="text-sm text-muted">Comptez le fond de caisse avant la première vente.</p>
          </div>
        </div>
        {data && data.length === 0 ? (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Aucune caisse active dans cette succursale. Créez-en une dans Paramètres.</p>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <Field label="Caisse">
              <Select name="register" required>
                {data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            {currencies.map((c) => (
              <Field key={c} label={`Fond de caisse en ${c}`}>
                <Input name={`open_${c}`} type="number" min={0} step={c === "CDF" ? 1 : 0.01} inputMode="decimal" defaultValue={0} />
              </Field>
            ))}
            <Button type="submit" size="lg" loading={saving} disabled={!data?.length}>
              Ouvrir la caisse
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
