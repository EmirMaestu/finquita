import { newId } from "@mostrador/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { requireActor } from "../auth/actor";
import { requireFull } from "../auth/permissions";
import { customers, priceListItems, priceLists, products } from "../db/schema/index";
import { auditFrom } from "../lib/audit";
import { conflict, notFound } from "../lib/errors";
import { validate } from "../lib/validate";

/** Listas de precios de venta (spec-cambios C2): las arma quien cambia precios. */
export const priceListRoutes = new Hono<AppEnv>();
const canPrice = requireFull("change_prices");

const listBody = z.object({
  name: z.string().trim().min(1).max(40),
  percentBp: z.number().int().min(-9000).max(50000).default(0),
  active: z.boolean().default(true),
});

async function withItems(db: AppEnv["Variables"]["db"], ids: string[]) {
  if (!ids.length) return [];
  const lists = await db.select().from(priceLists).where(inArray(priceLists.id, ids));
  const items = await db
    .select({
      listId: priceListItems.listId,
      productId: priceListItems.productId,
      priceCents: priceListItems.priceCents,
      name: products.name,
      retailCents: products.priceCents,
    })
    .from(priceListItems)
    .innerJoin(products, eq(products.id, priceListItems.productId))
    .where(inArray(priceListItems.listId, ids));
  const used = await db
    .select({ listId: customers.priceListId })
    .from(customers)
    .where(inArray(customers.priceListId, ids));
  return lists
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((l) => ({
      ...l,
      customers: used.filter((u) => u.listId === l.id).length,
      items: items
        .filter((i) => i.listId === l.id)
        .map(({ listId, ...i }) => i)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

priceListRoutes.get("/price-lists", requireActor(), async (c) => {
  const db = c.get("db");
  const rows = await db
    .select({ id: priceLists.id })
    .from(priceLists)
    .where(isNull(priceLists.deletedAt))
    .orderBy(asc(priceLists.name));
  return c.json(
    await withItems(
      db,
      rows.map((r) => r.id),
    ),
  );
});

priceListRoutes.post(
  "/price-lists",
  requireActor(),
  canPrice,
  validate("json", listBody),
  async (c) => {
    const db = c.get("db");
    const b = c.req.valid("json");
    const [dup] = await db
      .select({ id: priceLists.id })
      .from(priceLists)
      .where(and(eq(priceLists.name, b.name), isNull(priceLists.deletedAt)));
    if (dup || b.name.toLowerCase() === "minorista")
      throw conflict("Ya hay una lista con ese nombre.");
    const id = newId();
    await db.insert(priceLists).values({ id, ...b });
    await auditFrom(c, db, {
      action: "price_list.created",
      entityType: "price_list",
      entityId: id,
      after: b,
    });
    const [out] = await withItems(db, [id]);
    return c.json(out, 201);
  },
);

priceListRoutes.patch(
  "/price-lists/:id",
  requireActor(),
  canPrice,
  validate("json", listBody.partial()),
  async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const [before] = await db.select().from(priceLists).where(eq(priceLists.id, id));
    if (!before || before.deletedAt) throw notFound("No encontramos esa lista.");
    const b = c.req.valid("json");
    await db
      .update(priceLists)
      .set({ ...b, updatedAt: new Date() })
      .where(eq(priceLists.id, id));
    await auditFrom(c, db, {
      action: "price_list.updated",
      entityType: "price_list",
      entityId: id,
      before: { name: before.name, percentBp: before.percentBp, active: before.active },
      after: b,
    });
    const [out] = await withItems(db, [id]);
    return c.json(out);
  },
);

/** Baja: queda guardada (las ventas hechas con ella no cambian) y los clientes vuelven a minorista. */
priceListRoutes.delete("/price-lists/:id", requireActor(), canPrice, async (c) => {
  const db = c.get("db");
  const id = c.req.param("id");
  const [l] = await db.select().from(priceLists).where(eq(priceLists.id, id));
  if (!l || l.deletedAt) throw notFound("No encontramos esa lista.");
  await db.transaction(async (tx) => {
    await tx
      .update(priceLists)
      .set({ deletedAt: new Date(), active: false })
      .where(eq(priceLists.id, id));
    await tx
      .update(customers)
      .set({ priceListId: null, updatedAt: new Date() })
      .where(eq(customers.priceListId, id));
  });
  await auditFrom(c, db, { action: "price_list.deleted", entityType: "price_list", entityId: id });
  return c.json({ ok: true });
});

/** Precio propio de un producto en la lista (null lo saca: vuelve al % sobre la minorista). */
priceListRoutes.put(
  "/price-lists/:id/items/:productId",
  requireActor(),
  canPrice,
  validate("json", z.object({ priceCents: z.number().int().min(0).nullable() })),
  async (c) => {
    const db = c.get("db");
    const { id, productId } = c.req.param();
    const [l] = await db.select().from(priceLists).where(eq(priceLists.id, id));
    if (!l || l.deletedAt) throw notFound("No encontramos esa lista.");
    const [p] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId));
    if (!p) throw notFound("No encontramos ese producto.");
    const { priceCents } = c.req.valid("json");
    if (priceCents === null) {
      await db
        .delete(priceListItems)
        .where(and(eq(priceListItems.listId, id), eq(priceListItems.productId, productId)));
    } else {
      await db
        .insert(priceListItems)
        .values({ listId: id, productId, priceCents })
        .onConflictDoUpdate({
          target: [priceListItems.listId, priceListItems.productId],
          set: { priceCents },
        });
    }
    await auditFrom(c, db, {
      action: "price_list.item",
      entityType: "price_list",
      entityId: id,
      after: { productId, priceCents },
    });
    const [out] = await withItems(db, [id]);
    return c.json(out);
  },
);
