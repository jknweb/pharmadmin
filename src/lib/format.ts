export { formatMoney } from "@/lib/domain/money";

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const numberFmt = new Intl.NumberFormat("fr-FR");

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : dateFmt.format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : dateTimeFmt.format(d);
}

export function formatNumber(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? numberFmt.format(n) : "-";
}

export function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// Date du jour au format AAAA-MM-JJ dans le fuseau du navigateur
export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86_400_000);
}

export const movementLabels: Record<string, string> = {
  opening: "Stock initial",
  entry: "Entrée",
  exit: "Sortie",
  purchase_receipt: "Réception achat",
  sale: "Vente",
  sale_return: "Retour client",
  sale_void: "Annulation vente",
  transfer_out: "Transfert sortant",
  transfer_in: "Transfert entrant",
  adjustment: "Ajustement",
  loss: "Perte",
  expiry: "Péremption",
  supplier_return: "Retour fournisseur",
};

export const statusLabels: Record<string, string> = {
  draft: "Brouillon",
  ordered: "Commandée",
  partially_received: "Partiellement reçue",
  received: "Reçue",
  cancelled: "Annulée",
  sent: "Envoyé",
  completed: "Terminée",
  voided: "Annulée",
  partially_refunded: "Retour partiel",
  refunded: "Remboursée",
  open: "Ouverte",
  closed: "Fermée",
  in_progress: "En cours",
  active: "Actif",
  inactive: "Inactif",
  suspended: "Suspendu",
  disabled: "Désactivé",
  invited: "Invité",
  trialing: "Essai",
  past_due: "Paiement en retard",
  expired: "Expiré",
  unpaid: "Impayée",
  partially_paid: "Partiellement payée",
  paid: "Payée",
  quarantined: "Quarantaine",
  depleted: "Épuisé",
};

export function label(map: Record<string, string>, key: string | null | undefined): string {
  return key ? (map[key] ?? key) : "-";
}
