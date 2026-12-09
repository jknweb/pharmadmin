import { describe, expect, it } from "vitest";
import { parseCsv, toCsv, toExcelXml } from "./export";

describe("export", () => {
  it("échappe les cellules CSV et neutralise les formules", () => {
    const csv = toCsv([{ a: 'Doliprane; 500 "mg"', b: 1.5, c: "=SUM(A1)" }], [
      { header: "Nom", value: (r) => r.a },
      { header: "Prix", value: (r) => r.b },
      { header: "X", value: (r) => r.c },
    ]);
    expect(csv).toBe('﻿Nom;Prix;X\r\n"Doliprane; 500 ""mg""";1,5;\'=SUM(A1)');
  });

  it("produit un classeur XML avec des nombres typés", () => {
    const xml = toExcelXml([{ n: 3 }], [{ header: "N", value: (r) => r.n }]);
    expect(xml).toContain('<Data ss:Type="Number">3</Data>');
  });

  it("lit un CSV avec point-virgule et guillemets", () => {
    expect(parseCsv('nom;prix\n"Amox; 500";1200\n\nParacétamol;500')).toEqual([
      ["nom", "prix"],
      ["Amox; 500", "1200"],
      ["Paracétamol", "500"],
    ]);
  });

  it("détecte la virgule comme séparateur", () => {
    expect(parseCsv("a,b\r\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});
