import { guessMapping, parseCsv, templateCsv } from "@mostrador/shared";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { categories, members, settings } from "../src/db/schema/index";
import { as } from "./helpers/actors";
import { TEST_AUTH } from "./helpers/client";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });
const count = async (table: string) =>
  Number(
    (
      (await ref.t.db.execute(sql.raw(`select count(*)::int as n from "${table}"`))) as unknown as {
        n: number;
      }[]
    )[0]?.n ?? 0,
  );

describe("plantillas CSV", () => {
  it("importa la plantilla de productos con sus dos filas", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const rows = parseCsv(templateCsv("products"));
    const mapping = guessMapping(rows[0] ?? []);
    const pre = await carlos.post("/api/import/products/preview", { rows, mapping });
    expect(pre.body.summary).toMatchObject({ new: 2, errors: 0 });
    const ok = await carlos.post("/api/import/products/confirm", { rows, mapping });
    expect(ok.status).toBe(200);
    const list = await carlos.get("/api/products?q=Salame");
    expect(list.body.items.map((p: { name: string }) => p.name)).toContain("Salame tipo milán");
  });

  it("importa la plantilla de clientes con sus dos filas (y la segunda vez no duplica)", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const before = await count("customers");
    const rows = parseCsv(templateCsv("customers"));
    const pre = await carlos.post("/api/import/customers/preview", { rows });
    expect(pre.body.summary).toEqual({ new: 2, existing: 0, errors: 0 });
    const ok = await carlos.post("/api/import/customers/confirm", { rows });
    expect(ok.body.summary).toEqual({ new: 2, existing: 0, errors: 0 });
    expect(await count("customers")).toBe(before + 2);
    const again = await carlos.post("/api/import/customers/confirm", { rows });
    expect(again.body.summary).toEqual({ new: 0, existing: 2, errors: 0 });
  });

  it("importa proveedores y categorías desde sus plantillas", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const sup = await carlos.post("/api/import/suppliers/confirm", {
      rows: parseCsv(templateCsv("suppliers")),
    });
    expect(sup.body.summary).toEqual({ new: 2, existing: 0, errors: 0 });
    const cat = await carlos.post("/api/import/categories/confirm", {
      rows: parseCsv(templateCsv("categories")),
    });
    expect(cat.body.summary.errors).toBe(0);
    const names = (await ref.t.db.select().from(categories)).map((c) => c.name);
    expect(names).toContain("Bebidas");
    // El cajero no importa.
    const tomas = await as(app(), ref.t.db, "tomas");
    expect(
      (
        await tomas.post("/api/import/customers/preview", {
          rows: parseCsv(templateCsv("customers")),
        })
      ).status,
    ).toBe(403);
  });
});

describe("restablecer negocio", () => {
  it("borra productos, ventas, clientes y compras sin tocar usuarios ni ajustes", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const settingsBefore = await count("settings");
    expect(await count("products")).toBeGreaterThan(0);
    expect(await count("customers")).toBeGreaterThan(0);

    const julian = await as(app(), ref.t.db, "julian");
    expect(
      (await julian.post("/api/business/reset", { confirm: "Almacén La Esquina" })).status,
    ).toBe(403);
    const wrong = await carlos.post("/api/business/reset", { confirm: "otra cosa" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.message).toBe('Escribí "Almacén La Esquina" para confirmar.');

    const r = await carlos.post("/api/business/reset", { confirm: "almacén la esquina" });
    expect(r.status).toBe(200);
    for (const t of [
      "products",
      "barcodes",
      "sales",
      "customers",
      "suppliers",
      "purchase_orders",
      "shifts",
    ])
      expect(await count(t)).toBe(0);
    // Usuarios, ajustes, cajas y categorías quedan.
    expect((await ref.t.db.select().from(members)).length).toBe(5);
    expect(await count("registers")).toBe(1);
    expect(await count("categories")).toBeGreaterThan(0);
    const keys = (await ref.t.db.select().from(settings)).map((s) => s.key);
    expect(keys).toContain("pricing");
    expect(keys).toContain("reset");
    expect(await count("settings")).toBe(settingsBefore + 1);
    // Queda en Actividad y se sigue entrando.
    expect((await carlos.get("/api/me")).status).toBe(200);
    const log = await carlos.get("/api/audit?action=business.reset");
    expect(log.body).toHaveLength(1);
  });
});
