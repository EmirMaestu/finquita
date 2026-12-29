import { formatQty, newId, roundQty } from "@mostrador/shared";
import { and, eq, ne } from "drizzle-orm";
import {
  alerts,
  comboItems,
  products,
  type StockMovementKind,
  stockMovements,
} from "../db/schema/index";
import { raiseAlert } from "./alerts";
import { type DbOrTx, Rejection } from "./types";

export type StockChange = {
  productId: string;
  /** Con signo: + entra, − sale. En la unidad de venta del producto. */
  qty: number;
  kind: StockMovementKind;
  reason?: string | null;
  note?: string | null;
  refType?: string | null;
  refId?: string | null;
  lotId?: string | null;
  memberId?: string | null;
  deviceId?: string | null;
  deviceAt?: Date | null;
  status?: "applied" | "pending";
  id?: string;
};

export type StockResult = { movementId: string; productId: string; resultingQty: number | null };

/**
 * Agrega un movimiento al libro de stock y actualiza el total en la misma transacción.
 * Las presentaciones vinculadas (maple × 30) mueven el stock de su producto base.
 * Los servicios no llevan stock; los combos mueven el de cada componente. El stock puede
 * quedar negativo: se avisa, no se bloquea.
 */
export async function applyStock(tx: DbOrTx, ch: StockChange): Promise<StockResult | null> {
  const [p] = await tx.select().from(products).where(eq(products.id, ch.productId)).for("update");
  if (!p) throw new Rejection("El producto no existe");
  if (p.kind === "service") return null;
  if (p.kind === "combo") {
    const items = await tx.select().from(comboItems).where(eq(comboItems.comboId, p.id));
    for (const it of items) {
      await applyStock(tx, {
        ...ch,
        id: undefined,
        productId: it.productId,
        qty: roundQty(ch.qty * it.qty),
        note: ch.note ?? `Combo: ${p.name}`,
      });
    }
    return null;
  }

  let target = p;
  let q = ch.qty;
  if (p.stockBaseId) {
    const [base] = await tx
      .select()
      .from(products)
      .where(eq(products.id, p.stockBaseId))
      .for("update");
    if (!base) throw new Rejection("El producto base de la presentación no existe");
    target = base;
    q = roundQty(ch.qty * (p.stockBaseFactor ?? 1));
  }

  const id = ch.id ?? newId();
  const pending = ch.status === "pending";
  const resulting = pending ? null : roundQty(target.stockQty + q);
  await tx.insert(stockMovements).values({
    id,
    productId: target.id,
    kind: ch.kind,
    qty: q,
    resultingQty: resulting,
    reason: ch.reason ?? null,
    note: ch.note ?? null,
    status: pending ? "pending" : "applied",
    lotId: ch.lotId ?? null,
    refType: ch.refType ?? null,
    refId: ch.refId ?? null,
    memberId: ch.memberId ?? null,
    deviceId: ch.deviceId ?? null,
    deviceAt: ch.deviceAt ?? null,
  });
  if (resulting !== null) {
    await tx
      .update(products)
      .set({ stockQty: resulting, updatedAt: new Date() })
      .where(eq(products.id, target.id));
    // Un producto recién cargado desde el mostrador (sin stock todavía, "Completar ficha") no
    // avisa "stock negativo" al venderlo: el aviso es la ficha por completar (ronda 3).
    if (resulting < 0 && !target.needsReview) {
      await raiseAlert(tx, {
        kind: "negative_stock",
        severity: "danger",
        title: `${target.name}: stock negativo (${resulting})`,
        body: "Se vendió más de lo que había según el sistema. Revisá el stock.",
        refType: "product",
        refId: target.id,
        dedupeKey: `negative_stock:${target.id}`,
      });
    }
    await lowStockCheck(tx, target, resulting);
  }
  return { movementId: id, productId: target.id, resultingQty: resulting };
}

/**
 * Stock bajo: avisa cuando el stock cruza el mínimo hacia abajo (sin repetir) y el aviso
 * se resuelve solo cuando se repone.
 */
async function lowStockCheck(tx: DbOrTx, p: typeof products.$inferSelect, resulting: number) {
  const min = p.minStock;
  if (min == null || min <= 0) return;
  const key = `low_stock:${p.id}`;
  if (resulting < min && p.stockQty >= min && resulting >= 0) {
    await raiseAlert(tx, {
      kind: "low_stock",
      title: `${p.name}: quedan ${formatQty(resulting, p.saleUnit === "unit" ? "unit" : "kg")}`,
      body: `Está debajo del mínimo (${formatQty(min, p.saleUnit === "unit" ? "unit" : "kg")}). Entra al pedido sugerido.`,
      refType: "product",
      refId: p.id,
      dedupeKey: key,
    });
  } else if (resulting >= min && p.stockQty < min) {
    await tx
      .update(alerts)
      .set({ status: "resolved", resolvedAt: new Date() })
      .where(and(eq(alerts.dedupeKey, key), ne(alerts.status, "resolved")));
  }
}

/**
 * Aprobar o rechazar un ajuste que quedó pendiente (los que carga el repositor).
 * Al aprobar recién se mueve el stock, con la fecha de la aprobación.
 */
export async function reviewAdjustment(
  tx: DbOrTx,
  a: { movementId: string; approve: boolean; memberId: string },
) {
  const [m] = await tx
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.id, a.movementId))
    .for("update");
  if (!m) throw new Rejection("El ajuste no existe");
  if (m.status !== "pending") throw new Rejection("Ese ajuste ya fue revisado");
  if (!a.approve) {
    await tx
      .update(stockMovements)
      .set({ status: "rejected", approvedBy: a.memberId, approvedAt: new Date() })
      .where(eq(stockMovements.id, m.id));
    return { status: "rejected" as const, resultingQty: null };
  }
  const [p] = await tx.select().from(products).where(eq(products.id, m.productId)).for("update");
  if (!p) throw new Rejection("El producto no existe");
  const resulting = roundQty(p.stockQty + m.qty);
  await tx
    .update(products)
    .set({ stockQty: resulting, updatedAt: new Date() })
    .where(eq(products.id, p.id));
  await tx
    .update(stockMovements)
    .set({
      status: "applied",
      resultingQty: resulting,
      approvedBy: a.memberId,
      approvedAt: new Date(),
    })
    .where(eq(stockMovements.id, m.id));
  if (resulting < 0) {
    await raiseAlert(tx, {
      kind: "negative_stock",
      severity: "danger",
      title: `${p.name}: stock negativo (${resulting})`,
      body: "Revisá el stock.",
      refType: "product",
      refId: p.id,
      dedupeKey: `negative_stock:${p.id}`,
    });
  }
  return { status: "applied" as const, resultingQty: resulting };
}
