import { describe, expect, it } from "vitest";
import { QuantityError, formatStockQuantity, splitBaseQuantity, toBaseQuantity } from "./quantities";

const box = { name: "boîte", factor: 30 };

describe("toBaseQuantity", () => {
  it("convertit une unité de vente en unité de base", () => {
    expect(toBaseQuantity(2, box)).toBe(60);
    expect(toBaseQuantity(5, { name: "comprimé", factor: 1 })).toBe(5);
  });

  it("refuse les quantités nulles, négatives ou décimales", () => {
    expect(() => toBaseQuantity(0, box)).toThrow(QuantityError);
    expect(() => toBaseQuantity(-1, box)).toThrow(QuantityError);
    expect(() => toBaseQuantity(1.5, box)).toThrow(QuantityError);
  });

  it("refuse un facteur de conversion invalide", () => {
    expect(() => toBaseQuantity(1, { name: "x", factor: 0 })).toThrow(QuantityError);
  });
});

describe("splitBaseQuantity", () => {
  it("décompose le stock en unités et reste", () => {
    expect(splitBaseQuantity(75, box)).toEqual({ units: 2, remainder: 15 });
    expect(splitBaseQuantity(0, box)).toEqual({ units: 0, remainder: 0 });
  });
});

describe("formatStockQuantity", () => {
  it("affiche un stock lisible", () => {
    expect(formatStockQuantity(75, "comprimés", box)).toBe("2 boîte + 15 comprimés");
    expect(formatStockQuantity(60, "comprimés", box)).toBe("2 boîte");
    expect(formatStockQuantity(12, "comprimés", box)).toBe("12 comprimés");
    expect(formatStockQuantity(12, "flacons")).toBe("12 flacons");
  });
});
