import { type CatalogSettings, catalogSlug, DEFAULT_CATALOG } from "@mostrador/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { businesses, categories, products, settings } from "../db/schema/index";
import { notFound } from "../lib/errors";

/**
 * Catálogo online (spec-cambios C2): solo lectura y sin sesión. Productos activos de las
 * categorías elegidas, con el precio minorista y "Hay" o "No hay" (sin cantidades ni costos).
 */
export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/public/catalog/:slug", async (c) => {
  const db = c.get("db");
  const [b] = await db.select().from(businesses).limit(1);
  const [row] = await db.select().from(settings).where(eq(settings.key, "catalog"));
  const cfg: CatalogSettings = {
    ...DEFAULT_CATALOG,
    ...((row?.value as Partial<CatalogSettings>) ?? {}),
  };
  const slug = cfg.slug || (b ? catalogSlug(b.name) : "");
  if (!b || !cfg.enabled || c.req.param("slug").toLowerCase() !== slug)
    throw notFound("Este catálogo no existe o no está publicado.");

  const cats = await db
    .select({
      id: categories.id,
      name: categories.name,
      parentId: categories.parentId,
      sort: categories.sort,
    })
    .from(categories)
    .where(isNull(categories.deletedAt))
    .orderBy(asc(categories.sort), asc(categories.name));
  // Las elegidas y sus subcategorías (sin elegir ninguna: todas).
  const chosen = new Set(cfg.categoryIds);
  const shown = (id: string | null): boolean => {
    if (!chosen.size) return true;
    if (!id) return false;
    if (chosen.has(id)) return true;
    const parent = cats.find((x) => x.id === id)?.parentId ?? null;
    return parent ? chosen.has(parent) : false;
  };
  const top = (id: string | null) => {
    const cat = cats.find((x) => x.id === id);
    return cat?.parentId ?? cat?.id ?? null;
  };
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      priceCents: products.priceCents,
      saleUnit: products.saleUnit,
      categoryId: products.categoryId,
      stockQty: products.stockQty,
      kind: products.kind,
      stockBaseId: products.stockBaseId,
      variantOfId: products.variantOfId,
    })
    .from(products)
    .where(and(isNull(products.deletedAt), eq(products.active, true)))
    .orderBy(asc(products.name));
  const stockOf = new Map(rows.map((r) => [r.id, r.stockQty]));
  const items = rows
    .filter((r) => r.priceCents > 0 && shown(r.categoryId))
    .map((r) => ({
      id: r.id,
      name: r.name,
      priceCents: r.priceCents,
      unit: r.saleUnit === "unit" ? ("unit" as const) : ("kg" as const),
      // Los de 100 g se muestran por kilo.
      ...(r.saleUnit === "100g" ? { priceCents: r.priceCents * 10 } : {}),
      categoryId: top(r.categoryId),
      available:
        r.kind === "service" || r.kind === "combo"
          ? true
          : ((r.stockBaseId ? stockOf.get(r.stockBaseId) : r.stockQty) ?? 0) > 0,
    }));
  const used = new Set(items.map((i) => i.categoryId));
  return c.json({
    business: { name: b.name, address: b.address, city: b.city },
    welcome: cfg.welcome || null,
    whatsapp: cfg.whatsapp || null,
    categories: cats
      .filter((x) => !x.parentId && used.has(x.id))
      .map((x) => ({ id: x.id, name: x.name })),
    products: items,
  });
});
