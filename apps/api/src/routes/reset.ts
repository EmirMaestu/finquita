import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { actorOf, requireActor } from "../auth/actor";
import { requireFull } from "../auth/permissions";
import { businesses, settings } from "../db/schema/index";
import { auditFrom } from "../lib/audit";
import { ApiError, forbidden, notFound } from "../lib/errors";
import { validate } from "../lib/validate";

/**
 * Lo que borra "Restablecer negocio", de los hijos a los padres (las claves foráneas se
 * revisan al final de cada DELETE). Usuarios, ajustes, cajas, categorías, listas de precios
 * y gastos fijos quedan. DELETE (no TRUNCATE): así los triggers avisan a los dispositivos.
 */
const RESET_TABLES = [
  "alert_reads",
  "alerts",
  "sale_return_lines",
  "sale_returns",
  "sale_payments",
  "sale_lines",
  "sales",
  "ledger_allocations",
  "customer_ledger",
  "cash_movements",
  "shifts",
  "stock_count_lines",
  "stock_counts",
  "stock_movements",
  "lots",
  "shortages",
  "promotion_products",
  "promotions",
  "price_list_items",
  "combo_items",
  "supplier_payments",
  "supplier_invoices",
  "receipt_lines",
  "receipts",
  "purchase_order_lines",
  "purchase_orders",
  "standing_order_lines",
  "standing_orders",
  "supplier_products",
  "barcodes",
  "products",
  "customers",
  "suppliers",
] as const;

export const resetRoutes = new Hono<AppEnv>();

/**
 * Restablecer negocio (spec-cambios C2): borra productos, ventas, clientes y compras de
 * prueba. Es la única excepción a "nunca se borra": solo el dueño y escribiendo el nombre.
 */
resetRoutes.post(
  "/business/reset",
  requireActor(),
  requireFull("settings"),
  validate("json", z.object({ confirm: z.string().max(120) })),
  async (c) => {
    if (actorOf(c).member.role !== "owner") throw forbidden("Solo el dueño restablece el negocio.");
    const db = c.get("db");
    const [b] = await db.select().from(businesses).limit(1);
    if (!b) throw notFound("Todavía no hay negocio cargado.");
    const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
    if (norm(c.req.valid("json").confirm) !== norm(b.name))
      throw new ApiError(400, "confirm", `Escribí "${b.name}" para confirmar.`);
    const counts: Record<string, number> = {};
    const at = new Date().toISOString();
    await db.transaction(async (tx) => {
      for (const t of RESET_TABLES) {
        const r = await tx.execute(sql.raw(`DELETE FROM "${t}"`));
        counts[t] = Number((r as unknown as { count?: number }).count ?? 0);
      }
      // Los dispositivos ven el cambio y vacían su copia local (ventas y cola incluidas).
      await tx
        .insert(settings)
        .values({ key: "reset", value: { at } })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: { at }, updatedAt: new Date() },
        });
    });
    await auditFrom(c, db, {
      action: "business.reset",
      entityType: "business",
      entityId: b.id,
      after: {
        products: counts.products,
        sales: counts.sales,
        customers: counts.customers,
        suppliers: counts.suppliers,
      },
    });
    return c.json({ ok: true, at, deleted: counts });
  },
);
