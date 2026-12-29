import { newId, parseCsv } from "@mostrador/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { as } from "./helpers/actors";
import type { TestClient } from "./helpers/client";
import { TEST_AUTH } from "./helpers/client";
import { op, openShift, product, saleOf } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });

async function sell(tomas: TestClient) {
  const shift = newId();
  const r = await tomas.post("/api/sync/push", {
    deviceNow: new Date().toISOString(),
    ops: [
      openShift(shift),
      op("sale.create", saleOf(shift, [{ key: "coca", qty: 2 }], {}, 9001)),
      op("sale.create", saleOf(shift, [{ key: "yerba" }, { key: "cerveza", qty: 6 }], {}, 9002)),
    ],
  });
  expect(r.body.results.map((x: { status: string }) => x.status)).toEqual([
    "applied",
    "applied",
    "applied",
  ]);
}

describe("reportes extra", () => {
  it("plata en stock por producto y el total arriba, solo para quien ve costos", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const list = (await carlos.get("/api/products?q=Yerba")).body;
    const yerba = list.items.find((p: { id: string }) => p.id === product("yerba"));
    // 3 × $ 4.850.
    expect(yerba.stockValueCents).toBe(1_455_000);
    expect(list.stockValueCents).toBeGreaterThanOrEqual(1_455_000);
    const all = (await carlos.get("/api/products?limit=500")).body;
    const sum = all.items.reduce(
      (s: number, p: { stockValueCents: number | null }) => s + (p.stockValueCents ?? 0),
      0,
    );
    expect(all.stockValueCents).toBe(sum);

    const julian = await as(app(), ref.t.db, "julian");
    const hidden = (await julian.get("/api/products?q=Yerba")).body;
    expect(hidden.stockValueCents).toBeUndefined();
    expect(hidden.items[0].stockValueCents).toBeUndefined();

    const stock = (await carlos.get("/api/reports/stock")).body;
    const table = stock.tables.find((t: { key: string }) => t.key === "stock_value");
    expect(
      table.rows.find((r: { name: string }) => r.name === "Yerba Playadito 1 kg"),
    ).toMatchObject({
      value: 1_455_000,
    });
    const values = table.rows.map((r: { value: number }) => r.value);
    expect([...values].sort((a, b) => b - a)).toEqual(values);
  });

  it("los que más ganancia dejan, ordenados por margen en plata", async () => {
    await sell(await as(app(), ref.t.db, "tomas"));
    const carlos = await as(app(), ref.t.db, "carlos");
    const r = (await carlos.get("/api/reports/profitability?preset=today")).body;
    const top = r.tables.find((t: { key: string }) => t.key === "top_profit");
    expect(top.title).toBe("Los que más ganancia dejan");
    const margins = top.rows.map((x: { margin: number }) => x.margin);
    expect(margins.length).toBeGreaterThan(0);
    expect([...margins].sort((a, b) => b - a)).toEqual(margins);
    expect(margins.every((m: number) => m > 0)).toBe(true);
  });

  it("exporta las ventas con un renglón por ítem", async () => {
    const tomas = await as(app(), ref.t.db, "tomas");
    await sell(tomas);
    const carlos = await as(app(), ref.t.db, "carlos");
    const csv = await carlos.get("/api/sales-export?preset=today&format=csv");
    expect(csv.status).toBe(200);
    const rows = parseCsv(csv.body as string);
    expect(rows[0]?.slice(0, 7)).toEqual([
      "Fecha",
      "Hora",
      "Venta",
      "Estado",
      "Cajero",
      "Cliente",
      "Producto",
    ]);
    const sale = rows.filter((r) => r[2] === "009002");
    expect(sale.map((r) => r[6])).toEqual(["Yerba Playadito 1 kg", "Cerveza rubia lata 473 ml"]);
    expect(sale[1]?.[7]).toBe("6");
    // El cajero exporta solo lo suyo; Excel también sale.
    expect((await tomas.get("/api/sales-export?preset=today&format=xlsx")).status).toBe(200);
  });
});
