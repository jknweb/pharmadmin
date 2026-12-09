"use client";

import { useCallback, useState } from "react";
import { Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { Input } from "@/components/ui";
import { BarcodeScanner, ScanButton } from "@/components/barcode-scanner";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced, unwrap } from "@/lib/hooks/use-async";

export type PickedProduct = { id: string; name: string; dosage: string | null; base_unit: string; sale_price: number };

// Recherche d'un produit du catalogue (nom, DCI, code ou code-barres)
export function ProductPicker({ onPick, autoFocus }: { onPick: (p: PickedProduct) => void; autoFocus?: boolean }) {
  const { pharmacyId } = useWorkspace();
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const q = useDebounced(query.replace(/[,()*%\\]/g, " ").trim());

  const { data, loading } = useAsync(async () => {
    if (q.length < 1) return [];
    const res = await supabaseBrowser()
      .from("products")
      .select("id, name, dosage, base_unit, sale_price, barcode")
      .eq("pharmacy_id", pharmacyId)
      .eq("status", "active")
      .or(`name.ilike.%${q}%,generic_name.ilike.%${q}%,barcode.eq.${q},code.ilike.${q}`)
      .order("name")
      .limit(15);
    return unwrap(res) as (PickedProduct & { barcode: string | null })[];
  }, [pharmacyId, q]);

  const onDetected = useCallback((code: string) => {
    setScanning(false);
    setQuery(code);
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            autoFocus={autoFocus}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un produit"
            className="pl-9"
            aria-label="Rechercher un produit"
          />
        </div>
        <ScanButton onClick={() => setScanning(true)} />
      </div>
      {q && data ? (
        <ul className="max-h-64 overflow-y-auto rounded-xl border border-line">
          {data.length === 0 && !loading ? <li className="p-3 text-sm text-muted">Aucun produit trouvé.</li> : null}
          {data.map((p) => (
            <li key={p.id} className="border-b border-line last:border-0">
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas"
                onClick={() => {
                  onPick({ ...p, sale_price: Number(p.sale_price) });
                  setQuery("");
                }}
              >
                <span className="flex-1">
                  {p.name} {p.dosage ? <span className="text-muted">{p.dosage}</span> : null}
                </span>
                <span className="text-xs text-muted">{p.base_unit}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onDetected={onDetected} />
    </div>
  );
}
