import type { OpType, SyncOp } from "@mostrador/shared";
import { cashMovement, closeShift, drawerOpen, openShift } from "./cash";
import { adjustStock, noteShortage, upsertCustomer, upsertProduct } from "./catalog";
import { creditPayment } from "./credit";
import { confirmReceipt } from "./receipts";
import { createSale, lineRemoved, returnSale, voidSale } from "./sales";
import type { DbOrTx, OpContext } from "./types";

type Applier = (tx: DbOrTx, ctx: OpContext, payload: never) => Promise<unknown>;

const APPLIERS: Record<OpType, Applier> = {
  "sale.create": createSale as Applier,
  "sale.void": voidSale as Applier,
  "sale.return": returnSale as Applier,
  "sale.line_removed": lineRemoved as Applier,
  "cash.shift_open": openShift as Applier,
  "cash.movement": cashMovement as Applier,
  "cash.shift_close": closeShift as Applier,
  "cash.drawer_open": drawerOpen as Applier,
  "stock.adjust": adjustStock as Applier,
  "product.upsert": upsertProduct as Applier,
  "customer.upsert": upsertCustomer as Applier,
  "credit.payment": creditPayment as Applier,
  "shortage.note": noteShortage as Applier,
  "receipt.confirm": confirmReceipt as Applier,
};

export const OP_LABEL: Record<OpType, string> = {
  "sale.create": "venta",
  "sale.void": "anulación de venta",
  "sale.return": "devolución",
  "sale.line_removed": "ítem quitado",
  "cash.shift_open": "apertura de caja",
  "cash.movement": "movimiento de caja",
  "cash.shift_close": "cierre de caja",
  "cash.drawer_open": "apertura del cajón",
  "stock.adjust": "ajuste de stock",
  "product.upsert": "producto",
  "customer.upsert": "cliente",
  "credit.payment": "cobro de fiado",
  "shortage.note": "faltante",
  "receipt.confirm": "recepción de mercadería",
};

/** Aplica una operación del protocolo con el servicio de dominio que le corresponde. */
export function applyOp(tx: DbOrTx, ctx: OpContext, op: SyncOp): Promise<unknown> {
  return APPLIERS[op.type](tx, ctx, op.payload as never);
}
