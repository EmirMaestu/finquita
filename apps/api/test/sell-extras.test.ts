import { newId } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLog, products } from "../src/db/schema/index";
import { as } from "./helpers/actors";
import type { TestClient } from "./helpers/client";
import { TEST_AUTH } from "./helpers/client";
import { op, openShift, product, REGISTER } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });
const push = (c: TestClient, ops: unknown[]) =>
  c.post("/api/sync/push", { deviceNow: new Date().toISOString(), ops });

describe("Vender, extras", () => {
  it("un ítem quitado con motivo queda en Actividad y en el reporte de caja", async () => {
    const tomas = await as(app(), ref.t.db, "tomas");
    const shiftId = newId();
    const removed = (reason: "no_money" | "scan_error", totalCents: number) =>
      op("sale.line_removed", {
        id: newId(),
        registerId: REGISTER,
        shiftId,
        productId: product("cerveza"),
        description: "Cerveza",
        qty: 1,
        totalCents,
        reason,
      });
    const r = await push(tomas, [
      openShift(shiftId),
      removed("no_money", 230_000),
      removed("no_money", 230_000),
      removed("scan_error", 690_000),
    ]);
    expect(r.body.results.map((x: { status: string }) => x.status)).toEqual([
      "applied",
      "applied",
      "applied",
      "applied",
    ]);
    const entries = await ref.t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "sale.line_removed"));
    expect(entries).toHaveLength(3);
    // No mueve stock.
    const [cerveza] = await ref.t.db
      .select()
      .from(products)
      .where(eq(products.id, product("cerveza")));
    expect(cerveza?.stockQty).toBe(48);

    const carlos = await as(app(), ref.t.db, "carlos");
    const cash = (await carlos.get("/api/reports/cash?preset=today")).body;
    const table = cash.tables.find((t: { key: string }) => t.key === "removed");
    expect(table.rows).toEqual([
      { name: "Sin plata", count: 2, cents: 460_000 },
      { name: "Error de escaneo", count: 1, cents: 690_000 },
    ]);
  });

  it("precio al cobrar se guarda en el producto y baja a los dispositivos", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const r = await carlos.patch(`/api/products/${product("cerveza")}`, {
      changes: { priceAtCheckout: true },
    });
    expect(r.status).toBe(200);
    const [row] = await ref.t.db
      .select()
      .from(products)
      .where(eq(products.id, product("cerveza")));
    expect(row?.priceAtCheckout).toBe(true);
  });

  it("los ajustes nuevos arrancan apagados", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const s = (await carlos.get("/api/settings")).body;
    expect(s.features.removeReason).toBe(false);
    expect(s.pricing.weighedRoundingCents).toBe(0);
    expect(s.tickets.showCustomerBalance).toBe(false);
    const p = await carlos.put("/api/settings/pricing", { weighedRoundingCents: 5000 });
    expect(p.body.weighedRoundingCents).toBe(5000);
    expect((await carlos.put("/api/settings/pricing", { weighedRoundingCents: 2500 })).status).toBe(
      400,
    );
  });

  it("balanza: las etiquetas no pueden usar el prefijo de los códigos internos", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const bad = await carlos.put("/api/settings/scale", { labels: { prefixes: ["20"] } });
    expect(bad.status).toBe(400);
    const ok = await carlos.put("/api/settings/scale", {
      serial: true,
      labels: { enabled: true, prefixes: ["21", "22"], value: "price" },
    });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      serial: true,
      baudRate: 9600,
      labels: { enabled: true, prefixes: ["21", "22"], pluDigits: 5, value: "price" },
    });
  });
});
