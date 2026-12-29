import { lineTotal, newId } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { products } from "../src/db/schema/index";
import { as } from "./helpers/actors";
import type { TestClient } from "./helpers/client";
import { TEST_AUTH } from "./helpers/client";
import { op, openShift, product, REGISTER } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

// Combos con las promociones apagadas, como viene de fábrica.
const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });
const push = (c: TestClient, ops: unknown[]) =>
  c.post("/api/sync/push", { deviceNow: new Date().toISOString(), ops });
const row = async (id: string) =>
  (await ref.t.db.select().from(products).where(eq(products.id, id)))[0];

/** Una venta en efectivo de un producto (combo o variante) a su precio. */
function saleOfProduct(
  shiftId: string,
  p: { id: string; name: string; price: number },
  qty: number,
) {
  const total = lineTotal(p.price, qty);
  return {
    id: newId(),
    registerId: REGISTER,
    shiftId,
    number: 5000 + Math.floor(Math.random() * 1000),
    customerId: null,
    lines: [
      {
        id: newId(),
        kind: "product" as const,
        productId: p.id,
        description: p.name,
        qty,
        unit: "unit" as const,
        unitPriceCents: p.price,
        discountCents: 0,
        totalCents: total,
      },
    ],
    payments: [
      {
        id: newId(),
        method: "cash" as const,
        amountCents: total,
        tenderedCents: total,
        surchargeCents: 0,
        verified: false,
      },
    ],
    subtotalCents: total,
    discountCents: 0,
    surchargeCents: 0,
    totalCents: total,
    changeCents: 0,
    receiptType: "ticket" as const,
  };
}

describe("combos", () => {
  it("vender un combo descuenta el stock de cada componente (y anularlo lo devuelve)", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    // Combo "Mate completo": yerba + 2 cocas.
    const r = await carlos.post("/api/products", {
      name: "Combo mate completo",
      kind: "combo",
      priceCents: 1_500_000,
      comboItems: [
        { productId: product("yerba"), qty: 1 },
        { productId: product("coca"), qty: 2 },
      ],
    });
    expect(r.status).toBe(201);
    const combo = { id: r.body.id as string, name: "Combo mate completo", price: 1_500_000 };

    const tomas = await as(app(), ref.t.db, "tomas");
    const shiftId = newId();
    const sale = saleOfProduct(shiftId, combo, 2);
    const s = await push(tomas, [openShift(shiftId), op("sale.create", sale)]);
    expect(
      s.body.results.map((x: { reason?: string; status: string }) => x.reason ?? x.status),
    ).toEqual(["applied", "applied"]);
    expect((await row(product("yerba")))?.stockQty).toBe(1); // 3 − 2
    expect((await row(product("coca")))?.stockQty).toBe(10); // 14 − 4
    expect((await row(combo.id))?.stockQty).toBe(0);

    const v = await push(tomas, [
      op("sale.void", { saleId: sale.id, reason: "Prueba" }, { authorizedBy: "julian" }),
    ]);
    expect(v.body.results[0]).toMatchObject({ status: "applied" });
    expect((await row(product("yerba")))?.stockQty).toBe(3);
    expect((await row(product("coca")))?.stockQty).toBe(14);
  });

  it("un combo necesita componentes y no se ajusta su stock", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const empty = await carlos.post("/api/products", {
      name: "Combo vacío",
      kind: "combo",
      priceCents: 100,
    });
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toMatch(/al menos un componente/);
    const nested = await carlos.post("/api/products", {
      name: "Combo",
      kind: "combo",
      priceCents: 100,
      comboItems: [{ productId: product("coca"), qty: 1 }],
    });
    const bad = await carlos.post("/api/products", {
      name: "Combo de combos",
      kind: "combo",
      priceCents: 100,
      comboItems: [{ productId: nested.body.id, qty: 1 }],
    });
    expect(bad.status).toBe(400);
  });
});

describe("variantes", () => {
  it("cada variante tiene su stock y su código, y el precio del producto", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const parent = await carlos.post("/api/products", {
      name: "Alfajor Jorgito",
      priceCents: 90_000,
    });
    const mk = (variantName: string, code: string, stock: number) =>
      carlos.post("/api/products", {
        variantOfId: parent.body.id,
        variantName,
        barcodes: [code],
        initialStock: stock,
      });
    const choco = await mk("Chocolate", "7790000099011", 12);
    const dulce = await mk("Dulce de leche", "7790000099028", 8);
    expect(choco.status).toBe(201);
    expect(choco.body).toMatchObject({ name: "Alfajor Jorgito · Chocolate", priceCents: 90_000 });

    // Vender 3 de chocolate no toca el de dulce de leche.
    const tomas = await as(app(), ref.t.db, "tomas");
    const shiftId = newId();
    const sale = saleOfProduct(
      shiftId,
      { id: choco.body.id, name: choco.body.name, price: 90_000 },
      3,
    );
    const s = await push(tomas, [openShift(shiftId), op("sale.create", sale)]);
    expect(s.body.results[1]).toMatchObject({ status: "applied" });
    expect((await row(choco.body.id))?.stockQty).toBe(9);
    expect((await row(dulce.body.id))?.stockQty).toBe(8);

    // El precio sigue al producto.
    await carlos.patch(`/api/products/${parent.body.id}`, { changes: { priceCents: 100_000 } });
    expect((await row(choco.body.id))?.priceCents).toBe(100_000);
    expect((await row(dulce.body.id))?.priceCents).toBe(100_000);
    const own = await carlos.patch(`/api/products/${dulce.body.id}`, {
      changes: { priceCents: 50_000 },
    });
    expect(own.status).toBe(400);
    // Una variante no tiene variantes.
    const deep = await carlos.post("/api/products", {
      variantOfId: choco.body.id,
      variantName: "Triple",
    });
    expect(deep.status).toBe(400);
  });
});
