import { addProduct, emptyCart, listPrice, newId, type SalePriceList } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { saleLines } from "../src/db/schema/index";
import { as } from "./helpers/actors";
import type { TestClient } from "./helpers/client";
import { TEST_AUTH } from "./helpers/client";
import { customer, op, openShift, product, saleOf } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });
const push = (c: TestClient, ops: unknown[]) =>
  c.post("/api/sync/push", { deviceNow: new Date().toISOString(), ops });

type Change = { entity: string; id: string; op: string; data?: Record<string, unknown> };
async function pullAll(c: TestClient) {
  const changes: Change[] = [];
  let cursor = "0";
  for (let i = 0; i < 50; i++) {
    const r = await c.get(`/api/sync/pull?since=${cursor}&limit=1000`);
    changes.push(...r.body.changes);
    cursor = r.body.cursor;
    if (!r.body.hasMore) break;
  }
  return changes;
}

/** El dueño arma "Mayorista": −10 % sobre la minorista y la Coca a $ 4.000. */
async function mayorista(carlos: TestClient) {
  const r = await carlos.post("/api/price-lists", { name: "Mayorista", percentBp: -1000 });
  expect(r.status).toBe(201);
  const item = await carlos.put(`/api/price-lists/${r.body.id}/items/${product("coca")}`, {
    priceCents: 400_000,
  });
  expect(item.body.items).toMatchObject([{ productId: product("coca"), priceCents: 400_000 }]);
  return r.body.id as string;
}

describe("listas de precios de venta", () => {
  it("vende el mismo producto a dos clientes con listas distintas y da precios distintos", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const listId = await mayorista(carlos);
    // El dueño le asigna la lista a Tano; Rosa sigue en minorista.
    const assign = await push(carlos, [
      op(
        "customer.upsert",
        { id: customer("tano"), changes: { priceListId: listId } },
        { by: "carlos" },
      ),
    ]);
    expect(assign.body.results[0]).toMatchObject({ status: "applied" });

    // La Mac baja las listas y los clientes (para vender sin conexión).
    const tomas = await as(app(), ref.t.db, "tomas");
    const changes = await pullAll(tomas);
    const list = changes.find((c) => c.entity === "price_lists" && c.id === listId)
      ?.data as unknown as SalePriceList;
    expect(list).toMatchObject({ name: "Mayorista", percentBp: -1000 });
    expect(list.items).toEqual([{ productId: product("coca"), priceCents: 400_000 }]);
    const tano = changes.find((c) => c.entity === "customers" && c.id === customer("tano"));
    expect(tano?.data?.priceListId).toBe(listId);

    // Vender lo mismo a los dos: el precio sale de la lista de cada uno.
    const coca = { id: product("coca"), name: "Coca-Cola 2,25 L", priceCents: 460_000 };
    const sell = (who: string, l: SalePriceList | null, number: number) => {
      const price = listPrice(coca, l, 5000);
      const cart = addProduct(emptyCart(), { ...coca, saleUnit: "unit", categoryId: null }, 2, {
        list: l ? { name: l.name, priceCents: price } : null,
      }).cart;
      const base = saleOf(
        shiftId,
        [{ key: "coca", qty: 2 }],
        { method: "account", customerId: customer(who) },
        number,
      );
      const line = {
        ...(base.lines[0] as (typeof base.lines)[0]),
        unitPriceCents: price,
        totalCents: price * 2,
      };
      expect(cart.lines[0]?.unitPriceCents).toBe(price);
      return {
        ...base,
        lines: [line],
        subtotalCents: line.totalCents,
        totalCents: line.totalCents,
        payments: [
          { ...(base.payments[0] as (typeof base.payments)[0]), amountCents: line.totalCents },
        ],
      };
    };
    const shiftId = newId();
    const toTano = sell("tano", list, 4190);
    const toRosa = sell("rosa", null, 4191);
    const r = await push(tomas, [
      openShift(shiftId),
      op("sale.create", toTano),
      op("sale.create", toRosa),
    ]);
    expect(
      r.body.results.map((x: { status: string; reason?: string }) => x.reason ?? x.status),
    ).toEqual(["applied", "applied", "applied"]);
    const [tanoLine] = await ref.t.db
      .select()
      .from(saleLines)
      .where(eq(saleLines.saleId, toTano.id));
    const [rosaLine] = await ref.t.db
      .select()
      .from(saleLines)
      .where(eq(saleLines.saleId, toRosa.id));
    expect(tanoLine?.unitPriceCents).toBe(400_000);
    expect(rosaLine?.unitPriceCents).toBe(460_000);
  });

  it("el cajero no puede asignar una lista ni armarlas", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const listId = await mayorista(carlos);
    const tomas = await as(app(), ref.t.db, "tomas");
    const r = await push(tomas, [
      op("customer.upsert", { id: customer("rosa"), changes: { priceListId: listId } }),
    ]);
    expect(r.body.results[0]).toMatchObject({ status: "rejected" });
    expect((await tomas.post("/api/price-lists", { name: "Amigos" })).status).toBe(403);
  });

  it("dar de baja una lista devuelve a sus clientes a la minorista", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const listId = await mayorista(carlos);
    await push(carlos, [
      op(
        "customer.upsert",
        { id: customer("tano"), changes: { priceListId: listId } },
        { by: "carlos" },
      ),
    ]);
    expect((await carlos.get("/api/price-lists")).body[0]).toMatchObject({ customers: 1 });
    expect((await carlos.delete(`/api/price-lists/${listId}`)).status).toBe(200);
    expect((await carlos.get("/api/price-lists")).body).toEqual([]);
    const c = await carlos.get(`/api/customers/${customer("tano")}`);
    expect(c.body.priceListId).toBeNull();
  });
});
