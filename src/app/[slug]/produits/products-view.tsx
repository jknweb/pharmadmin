"use client";

import { useCallback, useState } from "react";
import { Download, FileUp, Plus, Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorBox, Input, PageHeader, ResponsiveList, Select, SkeletonRows } from "@/components/ui";
import { BarcodeScanner, ScanButton } from "@/components/barcode-scanner";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, useDebounced, unwrap } from "@/lib/hooks/use-async";
import { formatMoney, formatNumber } from "@/lib/format";
import { exportRows } from "@/lib/export";
import { ProductForm, type ProductRow } from "./product-form";
import { ImportDialog } from "./import-dialog";

const PAGE = 50;

export function sanitizeQuery(q: string) {
  return q.replace(/[,()*%\\]/g, " ").trim();
}

export function ProductsView() {
  const { pharmacyId, currency, can, canWrite } = useWorkspace();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<ProductRow | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const q = useDebounced(sanitizeQuery(query));

  const { data, error, loading, reload } = useAsync(async () => {
    let req = supabaseBrowser()
      .from("products")
      .select("*, categories(name)", { count: "exact" })
      .eq("pharmacy_id", pharmacyId)
      .eq("status", status)
      .order("name")
      .range(0, limit - 1);
    if (q) req = req.or(`name.ilike.%${q}%,generic_name.ilike.%${q}%,barcode.eq.${q},code.ilike.${q}`);
    const res = await req;
    return { rows: unwrap(res) as ProductRow[], count: res.count ?? 0 };
  }, [pharmacyId, q, status, limit]);

  const onDetected = useCallback((code: string) => {
    setScanning(false);
    setQuery(code);
  }, []);

  async function exportAll(format: "csv" | "xls") {
    const res = await supabaseBrowser().from("products").select("*, categories(name)").eq("pharmacy_id", pharmacyId).order("name").limit(5000);
    if (res.error) return toast.error(res.error);
    exportRows(
      format,
      res.data as ProductRow[],
      [
        { header: "nom", value: (r) => r.name },
        { header: "dci", value: (r) => r.generic_name },
        { header: "code", value: (r) => r.code },
        { header: "code_barres", value: (r) => r.barcode },
        { header: "categorie", value: (r) => r.categories?.name },
        { header: "forme", value: (r) => r.dosage_form },
        { header: "dosage", value: (r) => r.dosage },
        { header: "conditionnement", value: (r) => r.packaging },
        { header: "unite", value: (r) => r.base_unit },
        { header: "prix_vente", value: (r) => Number(r.sale_price) },
        { header: "stock_min", value: (r) => r.min_stock },
        { header: "ordonnance", value: (r) => (r.requires_prescription ? "oui" : "non") },
        { header: "statut", value: (r) => (r.status === "active" ? "actif" : "archivé") },
      ],
      "produits",
    );
  }

  const manage = canWrite("products.manage");

  return (
    <>
      <PageHeader
        title="Médicaments"
        description={data ? `${formatNumber(data.count)} produit(s) ${status === "active" ? "actif(s)" : "archivé(s)"}` : undefined}
        actions={
          <>
            {canWrite("products.import") ? (
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <FileUp aria-hidden className="size-4" /> Importer
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => exportAll("csv")}>
              <Download aria-hidden className="size-4" /> CSV
            </Button>
            <Button variant="secondary" onClick={() => exportAll("xls")}>
              <Download aria-hidden className="size-4" /> Excel
            </Button>
            {manage ? (
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden className="size-4" /> Nouveau produit
              </Button>
            ) : null}
          </>
        }
      />
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            placeholder="Nom, DCI, code ou code-barres"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            className="pl-9"
            aria-label="Rechercher un produit"
          />
        </div>
        <ScanButton onClick={() => setScanning(true)} />
        <Select value={status} onChange={(e) => setStatus(e.target.value as "active" | "inactive")} className="w-32 shrink-0" aria-label="Statut">
          <option value="active">Actifs</option>
          <option value="inactive">Archivés</option>
        </Select>
      </div>

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data && data.rows.length === 0 ? (
        <EmptyState
          title={q ? "Aucun produit trouvé" : "Aucun produit"}
          text={q ? "Vérifiez l'orthographe ou cherchez par DCI." : "Créez votre premier produit ou importez votre catalogue depuis un fichier CSV."}
          action={manage && !q ? <Button onClick={() => setEditing("new")}>Nouveau produit</Button> : undefined}
        />
      ) : null}
      {data && data.rows.length > 0 ? (
        <>
          <ResponsiveList
            items={data.rows}
            keyOf={(p) => p.id}
            onRowClick={(p) => setEditing(p)}
            columns={[
              {
                header: "Produit",
                cell: (p) => (
                  <div>
                    <p className="font-medium">
                      {p.name} {p.dosage ? <span className="text-muted">{p.dosage}</span> : null}
                    </p>
                    <p className="text-xs text-muted">{[p.generic_name, p.dosage_form, p.code].filter(Boolean).join(" · ")}</p>
                  </div>
                ),
              },
              { header: "Catégorie", cell: (p) => p.categories?.name ?? "-" },
              { header: "Unité", cell: (p) => p.base_unit },
              { header: "Stock min.", cell: (p) => p.min_stock, align: "right" },
              { header: "Prix de vente", cell: (p) => formatMoney(Number(p.sale_price), currency), align: "right" },
              { header: "", cell: (p) => (p.requires_prescription ? <Badge tone="blue">Ordonnance</Badge> : null) },
            ]}
            renderCard={(p) => (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {p.name} {p.dosage ? <span className="text-muted">{p.dosage}</span> : null}
                  </p>
                  <p className="truncate text-xs text-muted">{[p.generic_name, p.dosage_form, p.categories?.name].filter(Boolean).join(" · ") || p.base_unit}</p>
                  {p.requires_prescription ? <Badge tone="blue" className="mt-1">Ordonnance</Badge> : null}
                </div>
                <p className="shrink-0 font-semibold tabular-nums">{formatMoney(Number(p.sale_price), currency)}</p>
              </div>
            )}
          />
          {data.count > data.rows.length ? (
            <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)} loading={loading}>
              Afficher plus ({data.count - data.rows.length} restants)
            </Button>
          ) : null}
        </>
      ) : null}

      {editing ? (
        <ProductForm
          product={editing === "new" ? null : editing}
          readOnly={!manage}
          showCosts={can("products.view_costs")}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}
      <ImportDialog open={importing} onClose={() => setImporting(false)} onDone={() => void reload()} />
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onDetected={onDetected} />
    </>
  );
}
