import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedId } from "../src/seed/ids";
import { as } from "./helpers/actors";
import { TEST_AUTH, TestClient } from "./helpers/client";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });

describe("catálogo online", () => {
  it("apagado por defecto: la página pública no existe", async () => {
    const anon = new TestClient(app());
    expect((await anon.get("/api/public/catalog/almacen-la-esquina")).status).toBe(404);
  });

  it("muestra sin sesión las categorías elegidas, el precio minorista y si hay", async () => {
    const carlos = await as(app(), ref.t.db, "carlos");
    const r = await carlos.put("/api/settings/catalog", {
      enabled: true,
      categoryIds: [seedId("category:bebidas")],
      whatsapp: "0261 4567890",
      welcome: "Pedí y pasá a buscar",
    });
    expect(r.status).toBe(200);

    const anon = new TestClient(app());
    const c = await anon.get("/api/public/catalog/almacen-la-esquina");
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({
      business: { name: "Almacén La Esquina" },
      welcome: "Pedí y pasá a buscar",
      whatsapp: "0261 4567890",
      categories: [{ id: seedId("category:bebidas"), name: "Bebidas" }],
    });
    const coca = c.body.products.find((p: { name: string }) => p.name === "Coca-Cola 2,25 L");
    expect(coca).toEqual({
      id: seedId("product:coca"),
      name: "Coca-Cola 2,25 L",
      priceCents: 460_000,
      unit: "unit",
      categoryId: seedId("category:bebidas"),
      available: true,
    });
    // Solo bebidas, sin costos ni cantidades.
    expect(c.body.products.some((p: { name: string }) => p.name.startsWith("Yerba"))).toBe(false);
    expect(JSON.stringify(c.body)).not.toMatch(/costCents|stockQty/);

    // Con otra dirección elegida, la vieja deja de andar.
    await carlos.put("/api/settings/catalog", { slug: "la-esquina" });
    expect((await anon.get("/api/public/catalog/almacen-la-esquina")).status).toBe(404);
    expect((await anon.get("/api/public/catalog/la-esquina")).status).toBe(200);
    expect((await carlos.put("/api/settings/catalog", { slug: "Con Espacios" })).status).toBe(400);
  });
});
