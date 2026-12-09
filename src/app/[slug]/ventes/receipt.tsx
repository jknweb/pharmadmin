"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { Button, Modal } from "@/components/ui";
import { formatDateTime, formatMoney } from "@/lib/format";

export type ReceiptData = {
  number: string;
  date: string;
  currency: string;
  lines: { name: string; quantity: number; unit: string; unit_price: number; discount: number; total: number }[];
  total: number;
  payments: { label: string; amount: number; currency: string }[];
  change?: { amount: number; currency: string } | null;
  seller?: string | null;
  customer?: string | null;
  offline?: boolean;
  status?: string;
};

function ReceiptBody({ r }: { r: ReceiptData }) {
  const { ws } = useWorkspace();
  const p = ws.pharmacy;
  return (
    <div className="mx-auto w-full max-w-[80mm] font-mono text-[12px] leading-snug text-black">
      <p className="text-center text-[14px] font-bold">{p.name}</p>
      {p.address || p.city ? <p className="text-center">{[p.address, p.city].filter(Boolean).join(", ")}</p> : null}
      {p.phone ? <p className="text-center">Tél. {p.phone}</p> : null}
      {p.license_number ? <p className="text-center">Autorisation {p.license_number}</p> : null}
      <p className="my-2 border-t border-dashed border-black" />
      <p>
        {r.offline ? "Vente hors ligne (numéro attribué à l'envoi)" : `Ticket ${r.number}`}
        {r.status === "voided" ? " · ANNULÉE" : ""}
      </p>
      <p>{formatDateTime(r.date)}</p>
      {r.seller ? <p>Vendeur : {r.seller}</p> : null}
      {r.customer ? <p>Client : {r.customer}</p> : null}
      <p className="my-2 border-t border-dashed border-black" />
      {r.lines.map((l, i) => (
        <div key={i} className="mb-1">
          <p>{l.name}</p>
          <p className="flex justify-between">
            <span>
              {l.quantity} {l.unit} × {formatMoney(Number(l.unit_price), r.currency)}
            </span>
            <span>{formatMoney(Number(l.total), r.currency)}</span>
          </p>
          {Number(l.discount) > 0 ? <p className="text-right">remise -{formatMoney(Number(l.discount), r.currency)}</p> : null}
        </div>
      ))}
      <p className="my-2 border-t border-dashed border-black" />
      <p className="flex justify-between text-[14px] font-bold">
        <span>TOTAL</span>
        <span>{formatMoney(Number(r.total), r.currency)}</span>
      </p>
      {r.payments.map((pay, i) => (
        <p key={i} className="flex justify-between">
          <span>{pay.label}</span>
          <span>{formatMoney(pay.amount, pay.currency)}</span>
        </p>
      ))}
      {r.change && r.change.amount > 0 ? (
        <p className="flex justify-between font-bold">
          <span>Monnaie rendue</span>
          <span>{formatMoney(r.change.amount, r.change.currency)}</span>
        </p>
      ) : null}
      <p className="my-2 border-t border-dashed border-black" />
      <p className="text-center">{p.settings?.receipt_footer || "Merci de votre visite."}</p>
    </div>
  );
}

// Aperçu à l'écran et copie imprimable (seul élément visible à l'impression)
export function ReceiptModal({
  receipt,
  onClose,
  title = "Vente enregistrée",
  closeLabel = "Nouvelle vente",
}: {
  receipt: ReceiptData | null;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  return (
    <>
      <Modal
        open={!!receipt}
        onClose={onClose}
        title={title}
        footer={
          <>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer aria-hidden className="size-4" /> Imprimer
            </Button>
            <Button onClick={onClose}>{closeLabel}</Button>
          </>
        }
      >
        {receipt ? (
          <div className="rounded-xl bg-white p-3 ring-1 ring-line">
            <ReceiptBody r={receipt} />
          </div>
        ) : null}
      </Modal>
      {mounted && receipt
        ? createPortal(
            <div className="print-only">
              <ReceiptBody r={receipt} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
