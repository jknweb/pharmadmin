import { describe, expect, it } from "vitest";
import { convert, fromCents, lineTotalCents, toCents } from "./money";

describe("centimes", () => {
  it("évite les erreurs de flottants", () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30);
    expect(fromCents(toCents(1.15) * 3)).toBe(3.45);
  });
});

describe("lineTotalCents", () => {
  it("calcule le total d'une ligne avec remise", () => {
    expect(lineTotalCents(1.5, 3)).toBe(450);
    expect(lineTotalCents(1.5, 3, 0.5)).toBe(400);
  });

  it("refuse une remise supérieure au montant", () => {
    expect(() => lineTotalCents(1, 1, 2)).toThrow(RangeError);
  });

  it("refuse une quantité invalide", () => {
    expect(() => lineTotalCents(1, 0)).toThrow(RangeError);
    expect(() => lineTotalCents(1, 1.5)).toThrow(RangeError);
  });
});

describe("convert", () => {
  it("convertit selon le taux", () => {
    expect(convert(10, 2850)).toBe(28500);
    expect(convert(28500, 1 / 2850)).toBe(10);
  });

  it("refuse un taux nul ou négatif", () => {
    expect(() => convert(10, 0)).toThrow(RangeError);
  });
});
