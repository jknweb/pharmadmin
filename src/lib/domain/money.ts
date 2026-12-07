// Montants manipulés en centimes entiers pour éviter les erreurs d'arrondi des
// nombres flottants. Ces calculs servent à l'affichage : le serveur recalcule
// toujours les montants avant d'enregistrer une opération.

export type Currency = "USD" | "CDF" | (string & {});

export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) throw new RangeError("Montant invalide.");
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function lineTotalCents(unitPrice: number, quantity: number, discount = 0): number {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new RangeError("Quantité invalide.");
  const gross = toCents(unitPrice) * quantity;
  const discountCents = toCents(discount);
  if (discountCents < 0 || discountCents > gross) throw new RangeError("Remise invalide.");
  return gross - discountCents;
}

// Conversion avec un taux "1 unité de from = rate unités de to"
export function convert(amount: number, rate: number): number {
  if (!(rate > 0)) throw new RangeError("Taux de change invalide.");
  return fromCents(Math.round(toCents(amount) * rate));
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency: Currency): string {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("fr-CD", {
      style: "currency",
      currency,
      minimumFractionDigits: currency === "CDF" ? 0 : 2,
      maximumFractionDigits: currency === "CDF" ? 0 : 2,
    });
    formatters.set(currency, formatter);
  }
  return formatter.format(amount);
}
