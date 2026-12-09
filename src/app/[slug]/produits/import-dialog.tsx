"use client";

import { useState } from "react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Button, Modal } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { downloadFile, parseCsv } from "@/lib/export";
import { errorMessage } from "@/lib/errors";

const HEADERS: Record<string, string> = {
  nom: "name",
  name: "name",
  dci: "generic_name",
  code: "code",
  code_barres: "barcode",
  codebarres: "barcode",
  barcode: "barcode",
  forme: "dosage_form",
  dosage: "dosage",
  conditionnement: "packaging",
  unite: "base_unit",
  prix_vente: "sale_price",
  stock_min: "min_stock",
  prix_achat: "purchase_price",
  ordonnance: "requires_prescription",
};

const TEMPLATE = "nom;dci;code;code_barres;forme;dosage;conditionnement;unite;prix_vente;stock_min;prix_achat;ordonnance\r\nParacétamol 500;Paracétamol;PARA500;6001234567890;Comprimé;500 mg;Boîte de 20;comprimé;0,05;100;0,02;non\r\n";

type Parsed = {
  name: string;
  generic_name: string | null;
  code: string | null;
  barcode: string | null;
  dosage_form: string | null;
  dosage: string | null;
  packaging: string | null;
  base_unit: string;
  sale_price: number;
  min_stock: number;
  requires_prescription: boolean;
  purchase_price: number | null;
};

function normalizeHeader(h: string) {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
}

function num(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const n = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export function parseProductsCsv(text: string): { rows: Parsed[]; errors: string[] } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], errors: ["Le fichier ne contient aucune ligne de produit."] };
  const map = table[0].map((h) => HEADERS[normalizeHeader(h)] ?? null);
  if (!map.includes("name") || !map.includes("sale_price")) {
    return { rows: [], errors: ["Colonnes obligatoires manquantes : « nom » et « prix_vente »."] };
  }
  const rows: Parsed[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((cells, i) => {
    const get = (key: string) => {
      const idx = map.indexOf(key);
      const v = idx >= 0 ? cells[idx]?.trim() : undefined;
      return v === "" ? undefined : v;
    };
    const line = i + 2;
    const name = get("name");
    const price = num(get("sale_price"));
    const minStock = num(get("min_stock"));
    const cost = num(get("purchase_price"));
    if (!name) return errors.push(`Ligne ${line} : nom manquant.`);
    if (price === null || Number.isNaN(price) || price < 0) return errors.push(`Ligne ${line} : prix de vente invalide.`);
    if (Number.isNaN(minStock ?? 0) || Number.isNaN(cost ?? 0)) return errors.push(`Ligne ${line} : nombre invalide.`);
    rows.push({
      name,
      generic_name: get("generic_name") ?? null,
      code: get("code") ?? null,
      barcode: get("barcode") ?? null,
      dosage_form: get("dosage_form") ?? null,
      dosage: get("dosage") ?? null,
      packaging: get("packaging") ?? null,
      base_unit: get("base_unit") ?? "unité",
      sale_price: price,
      min_stock: Math.max(0, Math.round(minStock ?? 0)),
      requires_prescription: /^(oui|o|yes|y|1|vrai|true)$/i.test(get("requires_prescription") ?? ""),
      purchase_price: cost,
    });
  });
  return { rows, errors };
}

export function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { pharmacyId, can } = useWorkspace();
  const toast = useToast();
  const [parsed, setParsed] = useState<{ rows: Parsed[]; errors: string[] } | null>(null);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<{ created: number; failed: string[] } | null>(null);

  async function onFile(file: File | undefined) {
    setReport(null);
    if (!file) return setParsed(null);
    if (file.size > 5_000_000) return setParsed({ rows: [], errors: ["Fichier trop volumineux (5 Mo maximum)."] });
    setParsed(parseProductsCsv(await file.text()));
  }

  async function run() {
    if (!parsed?.rows.length) return;
    setRunning(true);
    const supabase = supabaseBrowser();
    let created = 0;
    const failed: string[] = [];
    const withCosts = can("products.view_costs");
    for (let i = 0; i < parsed.rows.length; i += 100) {
      const chunk = parsed.rows.slice(i, i + 100);
      const toRow = (r: Parsed) => {
        const { purchase_price, ...rest } = r;
        void purchase_price;
        return { ...rest, pharmacy_id: pharmacyId };
      };
      const inserted: { id: string; src: Parsed }[] = [];
      const res = await supabase.from("products").insert(chunk.map(toRow)).select("id");
      if (!res.error) res.data.forEach((p, idx) => inserted.push({ id: p.id, src: chunk[idx] }));
      else {
        // Lot refusé : on réessaie ligne par ligne pour isoler les erreurs
        for (const r of chunk) {
          const one = await supabase.from("products").insert(toRow(r)).select("id").single();
          if (one.error) failed.push(`${r.name} : ${errorMessage(one.error)}`);
          else inserted.push({ id: one.data.id, src: r });
        }
      }
      created += inserted.length;
      if (withCosts) {
        const costs = inserted
          .filter(({ src }) => src.purchase_price !== null)
          .map(({ id, src }) => ({ product_id: id, pharmacy_id: pharmacyId, purchase_price: src.purchase_price as number }));
        if (costs.length) {
          const c = await supabase.from("product_costs").insert(costs);
          if (c.error) failed.push(`Prix d'achat : ${errorMessage(c.error)}`);
        }
      }
    }
    setRunning(false);
    setReport({ created, failed });
    if (created) {
      toast.success(`${created} produit(s) importé(s).`);
      onDone();
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setParsed(null);
        setReport(null);
        onClose();
      }}
      title="Importer des produits"
      footer={
        <>
          <Button variant="secondary" onClick={() => downloadFile("﻿" + TEMPLATE, "modele-produits.csv", "text/csv;charset=utf-8")}>
            Télécharger le modèle
          </Button>
          <Button onClick={run} loading={running} disabled={!parsed?.rows.length || !!report}>
            Importer {parsed?.rows.length ? `${parsed.rows.length} produit(s)` : ""}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted">
          Fichier CSV (séparateur « ; » ou « , ») avec au minimum les colonnes <strong>nom</strong> et <strong>prix_vente</strong>. Les prix sont par unité de base, dans la
          devise de la pharmacie. Le stock s&apos;enregistre ensuite par lot, depuis la page Stocks.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:font-medium file:text-brand-800"
        />
        {parsed ? (
          <div className="rounded-xl bg-canvas p-3">
            <p>
              <strong>{parsed.rows.length}</strong> produit(s) prêts à importer.
            </p>
            {parsed.errors.length ? (
              <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-red-700">
                {parsed.errors.slice(0, 50).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : null}
            {parsed.rows.length ? (
              <p className="mt-2 text-xs text-muted">Aperçu : {parsed.rows.slice(0, 3).map((r) => r.name).join(", ")}…</p>
            ) : null}
          </div>
        ) : null}
        {report ? (
          <div className="rounded-xl bg-brand-50 p-3">
            <p>{report.created} produit(s) créé(s).</p>
            {report.failed.length ? (
              <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-red-700">
                {report.failed.slice(0, 50).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
