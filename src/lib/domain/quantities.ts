// Conversion entre unités de vente (boîte, plaquette...) et unité de base.
// Le stock est toujours stocké en unité de base, en nombre entier.

export type SaleUnit = {
  name: string;
  factor: number; // nombre d'unités de base contenues dans cette unité
};

export class QuantityError extends Error {}

function assertPositiveInteger(value: number, label: string) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new QuantityError(`${label} doit être un nombre entier strictement positif.`);
  }
}

export function toBaseQuantity(quantity: number, unit: SaleUnit): number {
  assertPositiveInteger(quantity, "La quantité");
  assertPositiveInteger(unit.factor, "Le facteur de conversion");
  const base = quantity * unit.factor;
  if (!Number.isSafeInteger(base)) {
    throw new QuantityError("Quantité trop élevée.");
  }
  return base;
}

// Décompose une quantité en unité de base pour l'affichage :
// 75 comprimés avec des boîtes de 30 => 2 boîtes et 15 comprimés.
export function splitBaseQuantity(baseQuantity: number, unit: SaleUnit): { units: number; remainder: number } {
  if (!Number.isInteger(baseQuantity) || baseQuantity < 0) {
    throw new QuantityError("La quantité en stock doit être un entier positif ou nul.");
  }
  assertPositiveInteger(unit.factor, "Le facteur de conversion");
  return {
    units: Math.floor(baseQuantity / unit.factor),
    remainder: baseQuantity % unit.factor,
  };
}

export function formatStockQuantity(baseQuantity: number, baseUnitName: string, unit?: SaleUnit): string {
  if (!unit || unit.factor === 1) {
    return `${baseQuantity} ${baseUnitName}`;
  }
  const { units, remainder } = splitBaseQuantity(baseQuantity, unit);
  if (remainder === 0) return `${units} ${unit.name}`;
  if (units === 0) return `${remainder} ${baseUnitName}`;
  return `${units} ${unit.name} + ${remainder} ${baseUnitName}`;
}
