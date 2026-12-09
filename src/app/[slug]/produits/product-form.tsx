"use client";

import { useCallback, useState } from "react";
import { Archive, ArchiveRestore, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { BarcodeScanner, ScanButton } from "@/components/barcode-scanner";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatMoney } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";

export type ProductRow = Database["public"]["Tables"]["products"]["Row"] & { categories: { name: string } | null };
type Unit = Database["public"]["Tables"]["product_units"]["Row"];

const FORMS = ["Comprimé", "Gélule", "Sirop", "Suspension", "Injectable", "Pommade", "Crème", "Gouttes", "Suppositoire", "Sachet", "Ovule", "Spray", "Solution", "Autre"];

export function ProductForm({
  product,
  readOnly,
  showCosts,
  onClose,
  onSaved,
}: {
  product: ProductRow | null;
  readOnly: boolean;
  showCosts: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { pharmacyId, currency } = useWorkspace();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [scanning, setScanning] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");

  const { data, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [cats, cost, units] = await Promise.all([
      supabase.from("categories").select("id, name").eq("pharmacy_id", pharmacyId).order("name"),
      product && showCosts ? supabase.from("product_costs").select("purchase_price").eq("product_id", product.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      product ? supabase.from("product_units").select("*").eq("product_id", product.id).order("factor") : Promise.resolve({ data: [], error: null }),
    ]);
    return {
      categories: unwrap(cats),
      cost: (cost.data as { purchase_price: number } | null)?.purchase_price ?? null,
      units: (unwrap(units) ?? []) as Unit[],
    };
  }, [pharmacyId, product?.id, showCosts]);

  const onDetected = useCallback((code: string) => {
    setBarcode(code);
    setScanning(false);
  }, []);

  async function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    const res = await supabaseBrowser().from("categories").insert({ pharmacy_id: pharmacyId, name }).select("id").single();
    if (res.error) return toast.error(res.error);
    setNewCategory("");
    setCategoryId(res.data.id);
    await reload();
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (readOnly) return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = String(f.get(k) ?? "").trim();
      return v === "" ? null : v;
    };
    const values = {
      name: String(f.get("name")).trim(),
      generic_name: text("generic_name"),
      code: text("code"),
      barcode: barcode.trim() || null,
      category_id: categoryId || null,
      dosage: text("dosage"),
      dosage_form: text("dosage_form"),
      packaging: text("packaging"),
      base_unit: String(f.get("base_unit")).trim() || "unité",
      sale_price: Number(f.get("sale_price")),
      min_stock: Number(f.get("min_stock") || 0),
      requires_prescription: f.get("requires_prescription") === "on",
      description: text("description"),
    };
    setSaving(true);
    const supabase = supabaseBrowser();
    let productId = product?.id;
    if (product) {
      const res = await supabase.from("products").update(values).eq("id", product.id);
      if (res.error) {
        setSaving(false);
        return toast.error(res.error);
      }
    } else {
      const res = await supabase.from("products").insert({ ...values, pharmacy_id: pharmacyId }).select("id").single();
      if (res.error) {
        setSaving(false);
        return toast.error(res.error);
      }
      productId = res.data.id;
    }
    const costRaw = String(f.get("purchase_price") ?? "").trim();
    if (showCosts && costRaw !== "" && productId) {
      const price = Number(costRaw);
      const existing = await supabase.from("product_costs").select("product_id").eq("product_id", productId).maybeSingle();
      const res = existing.data
        ? await supabase.from("product_costs").update({ purchase_price: price }).eq("product_id", productId)
        : await supabase.from("product_costs").insert({ product_id: productId, pharmacy_id: pharmacyId, purchase_price: price });
      if (res.error) toast.error(res.error);
    }
    setSaving(false);
    toast.success(product ? "Produit mis à jour." : "Produit créé.");
    onSaved();
  }

  async function toggleStatus() {
    if (!product) return;
    const next = product.status === "active" ? "inactive" : "active";
    const res = await supabaseBrowser().from("products").update({ status: next }).eq("id", product.id);
    if (res.error) return toast.error(res.error);
    toast.success(next === "inactive" ? "Produit archivé : il n'apparaît plus à la caisse." : "Produit réactivé.");
    onSaved();
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={product ? product.name : "Nouveau produit"}
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <>
            {product ? (
              <Button variant="ghost" onClick={toggleStatus} className="sm:mr-auto">
                {product.status === "active" ? <Archive aria-hidden className="size-4" /> : <ArchiveRestore aria-hidden className="size-4" />}
                {product.status === "active" ? "Archiver" : "Réactiver"}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" form="product-form" loading={saving}>
              Enregistrer
            </Button>
          </>
        )
      }
    >
      <form id="product-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <fieldset disabled={readOnly} className="contents">
          <Field label="Nom commercial" className="sm:col-span-2">
            <Input name="name" defaultValue={product?.name} required minLength={1} maxLength={200} />
          </Field>
          <Field label="DCI (nom générique)">
            <Input name="generic_name" defaultValue={product?.generic_name ?? ""} />
          </Field>
          <Field label="Code interne">
            <Input name="code" defaultValue={product?.code ?? ""} />
          </Field>
          <Field label="Code-barres">
            <div className="flex gap-2">
              <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} inputMode="numeric" />
              {!readOnly ? <ScanButton onClick={() => setScanning(true)} /> : null}
            </div>
          </Field>
          <Field label="Catégorie">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sans catégorie</option>
              {data?.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {!readOnly ? (
            <Field label="Nouvelle catégorie" hint="Facultatif">
              <div className="flex gap-2">
                <Input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Ex. Antibiotiques" />
                <Button variant="secondary" onClick={addCategory} disabled={!newCategory.trim()}>
                  Ajouter
                </Button>
              </div>
            </Field>
          ) : null}
          <Field label="Forme">
            <Input name="dosage_form" list="dosage-forms" defaultValue={product?.dosage_form ?? ""} />
            <datalist id="dosage-forms">
              {FORMS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </Field>
          <Field label="Dosage">
            <Input name="dosage" defaultValue={product?.dosage ?? ""} placeholder="Ex. 500 mg" />
          </Field>
          <Field label="Unité de base" hint="Plus petite unité vendue (comprimé, flacon…)">
            <Input name="base_unit" defaultValue={product?.base_unit ?? "unité"} required />
          </Field>
          <Field label="Conditionnement">
            <Input name="packaging" defaultValue={product?.packaging ?? ""} placeholder="Ex. Boîte de 3 plaquettes de 10" />
          </Field>
          <Field label={`Prix de vente par unité de base (${currency})`}>
            <Input name="sale_price" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={product?.sale_price ?? ""} required />
          </Field>
          {showCosts ? (
            <Field label={`Prix d'achat par unité de base (${currency})`} hint="Visible seulement par les rôles autorisés">
              <Input name="purchase_price" type="number" inputMode="decimal" min={0} step="0.0001" defaultValue={data?.cost ?? ""} key={String(data?.cost)} />
            </Field>
          ) : null}
          <Field label="Stock minimum (alerte)">
            <Input name="min_stock" type="number" inputMode="numeric" min={0} step={1} defaultValue={product?.min_stock ?? 0} />
          </Field>
          <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
            <input type="checkbox" name="requires_prescription" defaultChecked={product?.requires_prescription} className="size-5 accent-brand-700" />
            Vendu sur ordonnance
          </label>
          <Field label="Description" className="sm:col-span-2">
            <Textarea name="description" defaultValue={product?.description ?? ""} />
          </Field>
        </fieldset>
      </form>
      {product ? <UnitsEditor product={product} units={data?.units ?? []} readOnly={readOnly} onChange={reload} /> : null}
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onDetected={onDetected} />
    </Modal>
  );
}

function UnitsEditor({ product, units, readOnly, onChange }: { product: ProductRow; units: Unit[]; readOnly: boolean; onChange: () => void }) {
  const { pharmacyId, currency } = useWorkspace();
  const toast = useToast();
  const [adding, setAdding] = useState(false);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const price = String(f.get("sale_price") ?? "").trim();
    const res = await supabaseBrowser()
      .from("product_units")
      .insert({
        pharmacy_id: pharmacyId,
        product_id: product.id,
        name: String(f.get("name")).trim(),
        factor: Number(f.get("factor")),
        barcode: String(f.get("barcode") ?? "").trim() || null,
        sale_price: price === "" ? null : Number(price),
        is_default_sale: f.get("is_default") === "on",
      });
    if (res.error) return toast.error(res.error);
    setAdding(false);
    toast.success("Conditionnement ajouté.");
    onChange();
  }

  async function setDefault(unit: Unit) {
    const res = await supabaseBrowser().from("product_units").update({ is_default_sale: !unit.is_default_sale }).eq("id", unit.id);
    if (res.error) return toast.error(res.error);
    onChange();
  }

  return (
    <section className="mt-6 border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">Conditionnements de vente</h3>
        {!readOnly && !adding ? (
          <Button variant="soft" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" /> Ajouter
          </Button>
        ) : null}
      </div>
      <p className="mb-3 text-xs text-muted">
        Vente à l&apos;unité ({product.base_unit}) toujours possible. Ajoutez par exemple « Plaquette » = 10 {product.base_unit}s ou « Boîte » = 30.
      </p>
      {units.length > 0 ? (
        <ul className="mb-3 flex flex-col gap-2">
          {units.map((u) => (
            <li key={u.id} className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm">
              <div className="flex-1">
                <p className="font-medium">
                  {u.name} <span className="text-muted">= {u.factor} {product.base_unit}</span>
                </p>
                <p className="text-xs text-muted">
                  {formatMoney(Number(u.sale_price ?? Number(product.sale_price) * u.factor), currency)}
                  {u.sale_price === null ? " (calculé)" : ""}
                  {u.barcode ? ` · ${u.barcode}` : ""}
                </p>
              </div>
              {u.is_default_sale ? <Badge tone="green">Par défaut</Badge> : null}
              {!readOnly ? (
                <Button variant="ghost" size="sm" onClick={() => setDefault(u)}>
                  {u.is_default_sale ? "Retirer défaut" : "Par défaut"}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <form onSubmit={add} className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-2">
          <Field label="Nom">
            <Input name="name" required placeholder="Plaquette, Boîte…" />
          </Field>
          <Field label={`Nombre de ${product.base_unit}s`}>
            <Input name="factor" type="number" min={2} step={1} required inputMode="numeric" />
          </Field>
          <Field label={`Prix (${currency})`} hint="Vide : prix unitaire × quantité">
            <Input name="sale_price" type="number" min={0} step="0.01" inputMode="decimal" />
          </Field>
          <Field label="Code-barres">
            <Input name="barcode" inputMode="numeric" />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="is_default" className="size-5 accent-brand-700" /> Proposer par défaut à la caisse
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm">
              Enregistrer
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              <Trash2 aria-hidden className="size-4" /> Annuler
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
