import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { guessMapping, normalizeSheet } from "./importing";
import {
  IMPORT_TEMPLATES,
  readCategories,
  readCustomers,
  readSuppliers,
  templateCsv,
} from "./templates";

describe("plantillas CSV", () => {
  it("cada plantilla trae su encabezado y dos filas de ejemplo", () => {
    for (const kind of ["products", "customers", "suppliers", "categories"] as const) {
      const rows = parseCsv(templateCsv(kind));
      expect(rows[0]).toEqual(IMPORT_TEMPLATES[kind].headers);
      expect(rows).toHaveLength(3);
    }
  });

  it("la de productos se relaciona sola con las columnas del importador", () => {
    const rows = parseCsv(templateCsv("products"));
    const mapping = guessMapping(rows[0] ?? []);
    const items = normalizeSheet(rows, mapping);
    expect(items.map((i) => [i.name, i.priceCents, i.unit])).toEqual([
      ["Galletitas de agua 3 x 100 g", 190000, "unit"],
      ["Salame tipo milán", 1650000, "kg"],
    ]);
  });

  it("clientes, proveedores y categorías se leen por encabezado", () => {
    const c = readCustomers(parseCsv(templateCsv("customers")));
    expect(c.map((r) => r.error)).toEqual([null, null]);
    expect(c[1]?.data).toMatchObject({
      name: "Comedor Los Pinos",
      creditLimitCents: 1500000,
      terms: "weekly",
    });
    const s = readSuppliers(parseCsv(templateCsv("suppliers")));
    expect(s[0]?.data).toMatchObject({ name: "Mayorista Ejemplo", paymentTermsDays: 15 });
    const k = readCategories(parseCsv(templateCsv("categories")));
    expect(k[0]?.data).toEqual({ name: "Bebidas", child: "Gaseosas", marginBp: 3500 });
  });

  it("marca la fila con error y la columna que falta", () => {
    expect(
      readCustomers([
        ["Nombre", "Plazo"],
        ["", "Semanal"],
        ["Ana", "cada tanto"],
      ]),
    ).toEqual([
      { line: 2, data: null, error: "Falta el nombre" },
      {
        line: 3,
        data: null,
        error: 'El plazo "cada tanto" no es semanal, quincenal, 30 días ni fin de mes',
      },
    ]);
    expect(readCategories([["Rubro"], ["Bebidas"]])[0]?.error).toMatch(/Falta la columna/);
  });
});
