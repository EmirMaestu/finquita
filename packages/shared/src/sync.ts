/**
 * Protocolo de sincronización (spec § Ventas sin conexión).
 * Cada dispositivo manda lo que hizo como una cola de operaciones con op_id único.
 */
import { z } from "zod";
import { plainText } from "./validation";

// ── Tipos base ───────────────────────────────────────────────────────────────

export const uuid = z.uuid();
/** Tope de plata: $ 99.999.999 (más que eso es un dedo de más, no una venta). */
export const MAX_CENTS = 9_999_999_900;
/** Tope de cantidades: 1.000.000 unidades o kilos. */
export const MAX_QTY = 1_000_000;
/** Plata en centavos. */
export const cents = z.number().int().safe().min(-MAX_CENTS).max(MAX_CENTS);
export const positiveCents = cents.positive();
/** Cantidades con hasta tres decimales (pesables). */
export const qty = z
  .number()
  .finite()
  .min(-MAX_QTY)
  .max(MAX_QTY)
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, "Hasta tres decimales");
export const dateStr = z.iso.date();
export const isoDateTime = z.iso.datetime({ offset: true });

export const paymentMethod = z.enum(["cash", "debit", "credit", "transfer", "qr", "account"]);
export type PaymentMethodCode = z.infer<typeof paymentMethod>;

// ── Ventas ───────────────────────────────────────────────────────────────────

export const saleLine = z.object({
  id: uuid,
  kind: z.enum(["product", "misc", "promo", "container", "discount"]).default("product"),
  productId: uuid.nullable(),
  categoryId: uuid.nullable().optional(),
  description: z.string().min(1).max(200),
  qty: qty.refine((v) => v !== 0, "La cantidad no puede ser cero"),
  unit: z.enum(["unit", "kg"]).default("unit"),
  unitPriceCents: cents,
  discountCents: cents.nonnegative().default(0),
  totalCents: cents,
  promotionId: uuid.nullable().optional(),
  note: z.string().max(200).nullable().optional(),
});

export const salePayment = z.object({
  id: uuid,
  method: paymentMethod,
  amountCents: positiveCents,
  tenderedCents: cents.nonnegative().nullable().optional(),
  surchargeCents: cents.default(0),
  verified: z.boolean().default(false),
  customerId: uuid.nullable().optional(),
});

export const saleCreate = z
  .object({
    id: uuid,
    registerId: uuid,
    shiftId: uuid.nullable(),
    number: z.number().int().positive(),
    customerId: uuid.nullable().default(null),
    lines: z.array(saleLine).min(1, "La venta no tiene ítems"),
    payments: z.array(salePayment).min(1, "La venta no tiene pagos"),
    subtotalCents: cents,
    discountCents: cents.nonnegative().default(0),
    surchargeCents: cents.default(0),
    totalCents: cents.nonnegative(),
    changeCents: cents.nonnegative().default(0),
    receiptType: z.enum(["ticket", "invoice"]).default("ticket"),
    note: z.string().max(500).nullable().optional(),
  })
  .superRefine((s, ctx) => {
    const lines = s.lines.reduce((a, l) => a + l.totalCents, 0);
    if (lines !== s.subtotalCents) {
      ctx.addIssue({
        code: "custom",
        path: ["subtotalCents"],
        message: "No coincide con los ítems",
      });
    }
    if (s.subtotalCents - s.discountCents + s.surchargeCents !== s.totalCents) {
      ctx.addIssue({
        code: "custom",
        path: ["totalCents"],
        message: "No coincide con el subtotal",
      });
    }
    const paid = s.payments.reduce((a, p) => a + p.amountCents, 0);
    if (paid - s.changeCents !== s.totalCents) {
      ctx.addIssue({ code: "custom", path: ["payments"], message: "Los pagos no cubren el total" });
    }
    const cash = s.payments
      .filter((p) => p.method === "cash")
      .reduce((a, p) => a + p.amountCents, 0);
    if (s.changeCents > cash) {
      ctx.addIssue({
        code: "custom",
        path: ["changeCents"],
        message: "El vuelto sale del efectivo",
      });
    }
    const account = s.payments.some((p) => p.method === "account");
    if (account && !s.customerId) {
      ctx.addIssue({
        code: "custom",
        path: ["customerId"],
        message: "El fiado necesita un cliente",
      });
    }
    const ids = new Set(s.lines.map((l) => l.id));
    if (ids.size !== s.lines.length) {
      ctx.addIssue({ code: "custom", path: ["lines"], message: "Líneas repetidas" });
    }
  });

export const saleVoid = z.object({
  saleId: uuid,
  reason: z.string().min(1).max(200),
  /** Turno donde se devuelve la plata (si el de la venta ya cerró). */
  shiftId: uuid.nullable().optional(),
});

/** Ítem quitado de la venta en curso, con su motivo (Ajustes > Funciones). No mueve stock ni caja. */
export const lineRemoved = z.object({
  id: uuid,
  registerId: uuid,
  shiftId: uuid.nullable().optional(),
  productId: uuid.nullable(),
  description: z.string().min(1).max(200),
  qty,
  totalCents: cents,
  reason: z.enum(["regret", "scan_error", "no_money", "other"]),
  note: z.string().max(200).nullable().optional(),
});

export const saleReturn = z.object({
  id: uuid,
  saleId: uuid,
  reason: z.enum(["expired", "faulty", "exchange", "billing_error", "other"]),
  refundMethod: z.enum(["cash", "same", "credit"]),
  shiftId: uuid.nullable(),
  lines: z
    .array(
      z.object({
        id: uuid,
        saleLineId: uuid,
        qty: qty.refine((v) => v > 0, "La cantidad tiene que ser positiva"),
        totalCents: cents.nonnegative(),
        destination: z.enum(["shelf", "waste"]),
      }),
    )
    .min(1),
  totalCents: cents.nonnegative(),
});

// ── Caja ─────────────────────────────────────────────────────────────────────

/** Conteo por denominación: { "20000": 3, "1000": 5 } (valor en pesos → cantidad). */
export const denominations = z.record(z.string().regex(/^\d+$/), z.number().int().nonnegative());

export const shiftOpen = z.object({
  shiftId: uuid,
  registerId: uuid,
  openingFloatCents: cents.nonnegative(),
  counts: denominations.nullable().optional(),
  note: z.string().max(500).nullable().optional(),
});

export const cashMovement = z.object({
  id: uuid,
  shiftId: uuid,
  kind: z.enum(["withdrawal", "expense", "income", "supplier_payment"]),
  amountCents: positiveCents,
  reason: z.string().min(1, "Contá el motivo").max(200),
  category: z
    .enum(["cleaning", "freight", "maintenance", "salary_advance", "other"])
    .nullable()
    .optional(),
  note: z.string().max(500).nullable().optional(),
  invoiceId: uuid.nullable().optional(),
  /** Foto del comprobante del gasto (opcional). */
  photoId: uuid.nullable().optional(),
});

/** Abrir el cajón sin venta: queda en Actividad (y, con el PIN apagado, avisa al dueño). */
export const drawerOpen = z.object({
  id: uuid,
  registerId: uuid,
  shiftId: uuid.nullable().optional(),
});

export const shiftClose = z
  .object({
    shiftId: uuid,
    countedCashCents: cents.nonnegative(),
    counts: denominations.nullable().optional(),
    otherMedia: z
      .record(z.string(), z.object({ counted: cents.nonnegative(), expected: cents.nonnegative() }))
      .nullable()
      .optional(),
    /** Lo que calculó el dispositivo (el servidor lo recalcula). */
    expectedCashCents: cents,
    differenceCents: cents,
    note: z.string().max(500).nullable().optional(),
    leftFloatCents: cents.nonnegative(),
    withdrawnCents: cents.nonnegative(),
  })
  .refine((s) => s.leftFloatCents <= s.countedCashCents, {
    path: ["leftFloatCents"],
    message: "No puede quedar más de lo contado",
  });

// ── Stock y catálogo ─────────────────────────────────────────────────────────

export const stockAdjust = z
  .object({
    id: uuid,
    productId: uuid,
    /** Lo que entra (+) o sale (−)… */
    qty: qty.optional(),
    /** …o el stock real contado. */
    realQty: qty.optional(),
    reason: z.enum([
      "waste",
      "breakage",
      "expired",
      "missing",
      "internal_use",
      "load_error",
      "other",
    ]),
    note: z.string().max(500).nullable().optional(),
  })
  .refine((a) => (a.qty === undefined) !== (a.realQty === undefined), {
    message: "Indicá la cantidad o el stock real",
    path: ["qty"],
  });

export const productFields = z
  .object({
    name: plainText(120),
    categoryId: uuid.nullable(),
    kind: z.enum(["product", "service", "combo"]),
    internalCode: z.string().max(20).nullable(),
    saleUnit: z.enum(["unit", "kg", "100g"]),
    priceCents: cents.nonnegative(),
    costCents: cents.nonnegative().nullable(),
    marginBp: z.number().int().nullable(),
    fixedPrice: z.boolean(),
    vatBp: z.number().int(),
    minStock: qty.refine((v) => v >= 0, "No puede ser negativo").nullable(),
    location: z.string().max(60).nullable(),
    ageRestricted: z.boolean(),
    tracksExpiry: z.boolean(),
    quickButton: z.boolean(),
    /** Al agregarlo en Vender pide el importe (como F3 Varios, pero con el producto). */
    priceAtCheckout: z.boolean(),
    active: z.boolean(),
    needsReview: z.boolean(),
    purchaseUnitName: z.string().max(30).nullable(),
    purchaseUnitQty: qty.nullable(),
    /** Presentación vinculada: comparte el stock de otro producto. */
    stockBaseId: uuid.nullable(),
    stockBaseFactor: qty.refine((v) => v > 0, "Tiene que ser mayor a cero").nullable(),
    /** Variante de otro producto (sabor, color, talle): su stock y su código, el mismo precio. */
    variantOfId: uuid.nullable(),
    variantName: z.string().trim().min(1).max(40).nullable(),
    /** Servicios (recargas): comisión en puntos básicos. */
    commissionBp: z.number().int().min(0).max(10000).nullable(),
    /** Envase retornable que se cobra aparte. */
    containerProductId: uuid.nullable(),
    photoUrl: z.string().max(500).nullable(),
  })
  .partial();
export type ProductFields = z.infer<typeof productFields>;

export const productUpsert = z
  .object({
    id: uuid,
    /** Solo los campos que cambió el dispositivo. */
    changes: productFields,
    /** Los valores que el dispositivo tenía antes de cambiar (para registrar ediciones concurrentes). */
    base: productFields.optional(),
    barcodes: z
      .array(z.string().regex(/^\d{4,14}$/, "Un código de barras tiene de 4 a 14 números"))
      .optional(),
    /** Stock inicial del alta rápida. */
    initialStock: qty.refine((v) => v >= 0, "No puede ser negativo").optional(),
    /** Combo: sus componentes (reemplazan a los que tenía). */
    comboItems: z
      .array(
        z.object({
          productId: uuid,
          qty: qty.refine((v) => v > 0, "La cantidad tiene que ser positiva"),
        }),
      )
      .max(30)
      .optional(),
  })
  .superRefine((p, ctx) => {
    // Lo que se vende por unidad no tiene medias unidades.
    if (p.changes.saleUnit === "unit") {
      for (const [k, v] of [
        ["initialStock", p.initialStock],
        ["minStock", p.changes.minStock],
        ["purchaseUnitQty", p.changes.purchaseUnitQty],
      ] as const) {
        if (typeof v === "number" && !Number.isInteger(v))
          ctx.addIssue({
            code: "custom",
            path: k === "initialStock" ? [k] : ["changes", k],
            message: "Se vende por unidad: tiene que ser un número entero",
          });
      }
    }
  });

// ── Clientes y fiado ─────────────────────────────────────────────────────────

export const customerUpsert = z.object({
  id: uuid,
  changes: z
    .object({
      name: plainText(120),
      nickname: plainText(60, 0).nullable(),
      phone: z
        .string()
        .max(30)
        .regex(/^[\d\s()+-]*$/, "Solo números (y + para el país)")
        .nullable(),
      address: z.string().max(200).nullable(),
      dni: z
        .string()
        .regex(/^\d{6,9}$/, "El DNI tiene de 6 a 9 números")
        .nullable(),
      creditLimitCents: cents.nonnegative(),
      terms: z.enum(["weekly", "biweekly", "30d", "month_end"]),
      notes: z.string().max(500).nullable(),
      /** Lista de precios de venta (null: minorista). */
      priceListId: uuid.nullable(),
      active: z.boolean(),
    })
    .partial(),
});

export const creditPayment = z.object({
  id: uuid,
  customerId: uuid,
  amountCents: positiveCents,
  method: paymentMethod.exclude(["account"]),
  /** El efectivo entra a la caja del turno. */
  shiftId: uuid.nullable(),
  /** A qué deudas se aplica: las más viejas primero o tickets elegidos. */
  applyTo: z.union([z.literal("oldest"), z.array(uuid).min(1)]).default("oldest"),
  note: z.string().max(200).nullable().optional(),
});

export const shortageNote = z.object({
  id: uuid,
  productId: uuid,
  note: z.string().max(200).nullable().optional(),
});

/** Recepción de mercadería, con o sin pedido. Queda en cola si no hay conexión. */
export const receiptConfirm = z
  .object({
    id: uuid,
    kind: z.enum(["order", "no_order", "wholesale"]),
    orderId: uuid.nullable().optional(),
    supplierId: uuid.nullable().optional(),
    /** Foto del remito o la factura: se sube aparte (PUT /api/files/:id). */
    photoId: uuid.nullable().optional(),
    invoiceNumber: z.string().max(40).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    lines: z
      .array(
        z.object({
          id: uuid,
          productId: uuid,
          orderLineId: uuid.nullable().optional(),
          /** Lo que llegó, dañados incluidos. */
          qty: z.number().min(0).max(100_000),
          damagedQty: z.number().min(0).max(100_000).default(0),
          /** Solo quien ve costos lo manda. */
          unitCostCents: z.number().int().min(0).nullable().optional(),
          lotCode: z.string().max(40).nullable().optional(),
          expiresOn: z.iso.date().nullable().optional(),
          /** "Actualizar precio": el precio nuevo, si se tocó en la recepción. */
          newPriceCents: z.number().int().min(0).nullable().optional(),
        }),
      )
      .min(1, "La recepción no tiene productos.")
      .max(500),
  })
  .superRefine((r, ctx) => {
    const floor = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    r.lines.forEach((l, i) => {
      if (l.damagedQty > l.qty)
        ctx.addIssue({
          code: "custom",
          path: ["lines", i, "damagedQty"],
          message: "No puede haber más dañados que recibidos",
        });
      if (l.expiresOn && l.expiresOn < floor)
        ctx.addIssue({
          code: "custom",
          path: ["lines", i, "expiresOn"],
          message: "Ya pasó: revisá la fecha",
        });
    });
  });

// ── Operaciones ──────────────────────────────────────────────────────────────

export const OP_PAYLOADS = {
  "sale.create": saleCreate,
  "sale.void": saleVoid,
  "sale.return": saleReturn,
  "sale.line_removed": lineRemoved,
  "cash.shift_open": shiftOpen,
  "cash.movement": cashMovement,
  "cash.shift_close": shiftClose,
  "cash.drawer_open": drawerOpen,
  "stock.adjust": stockAdjust,
  "product.upsert": productUpsert,
  "customer.upsert": customerUpsert,
  "credit.payment": creditPayment,
  "shortage.note": shortageNote,
  "receipt.confirm": receiptConfirm,
} as const;

export type OpType = keyof typeof OP_PAYLOADS;
export const OP_TYPES = Object.keys(OP_PAYLOADS) as OpType[];
export type OpPayload<T extends OpType> = z.infer<(typeof OP_PAYLOADS)[T]>;

const envelope = {
  opId: uuid,
  memberId: uuid,
  /** Quién autorizó con su PIN en el dispositivo, si hizo falta. */
  authorizedBy: uuid.nullable().optional(),
  /** Hora del dispositivo cuando ocurrió. */
  deviceAt: isoDateTime,
};

export const syncOp = z.discriminatedUnion(
  "type",
  OP_TYPES.map((type) =>
    z.object({ ...envelope, type: z.literal(type), payload: OP_PAYLOADS[type] }),
  ) as unknown as [
    z.ZodObject<{ type: z.ZodLiteral<OpType> }>,
    ...z.ZodObject<{ type: z.ZodLiteral<OpType> }>[],
  ],
);

export type SyncOp = {
  [T in OpType]: {
    opId: string;
    memberId: string;
    authorizedBy?: string | null;
    deviceAt: string;
    type: T;
    payload: OpPayload<T>;
  };
}[OpType];

export const MAX_PUSH_BATCH = 100;

export const pushRequest = z.object({
  /** Reloj del dispositivo al mandar: si difiere más de 5 min del servidor, se marca. */
  deviceNow: isoDateTime,
  ops: z.array(z.unknown()).min(1).max(MAX_PUSH_BATCH),
});

export type OpResult =
  | { opId: string; status: "applied"; duplicate?: boolean; result?: Record<string, unknown> }
  | { opId: string; status: "rejected"; duplicate?: boolean; reason: string };

export type PushResponse = { results: OpResult[]; serverNow: string };

/** Valida una operación; si no se puede leer el op_id, devuelve null. */
export function parseOp(
  raw: unknown,
): { ok: true; op: SyncOp } | { ok: false; opId: string | null; reason: string } {
  const r = syncOp.safeParse(raw);
  if (r.success) return { ok: true, op: r.data as unknown as SyncOp };
  const opId =
    typeof raw === "object" &&
    raw &&
    "opId" in raw &&
    typeof raw.opId === "string" &&
    uuid.safeParse(raw.opId).success
      ? raw.opId
      : null;
  const issue = r.error.issues[0];
  const where = issue?.path.join(".");
  return {
    ok: false,
    opId,
    reason: `Datos inválidos${where ? ` en ${where}` : ""}: ${issue?.message ?? ""}`,
  };
}

// ── Reglas de conflicto ──────────────────────────────────────────────────────

export const CLOCK_SKEW_MS = 5 * 60_000;

/** La hora del dispositivo difiere en más de 5 minutos de la del servidor. */
export function isClockSkewed(deviceNow: Date, serverNow: Date): boolean {
  return Math.abs(deviceNow.getTime() - serverNow.getTime()) > CLOCK_SKEW_MS;
}

/**
 * Edición concurrente: gana el último cambio que llega al servidor, campo por campo.
 * Devuelve los campos a aplicar y cuáles pisan un cambio que el dispositivo no vio.
 */
export function mergeFields<T extends Record<string, unknown>>(
  current: T,
  changes: Partial<T>,
  base?: Partial<T>,
): { apply: Partial<T>; overwritten: (keyof T)[] } {
  const apply: Partial<T> = {};
  const overwritten: (keyof T)[] = [];
  for (const key of Object.keys(changes) as (keyof T)[]) {
    const next = changes[key];
    if (next === undefined) continue;
    if (JSON.stringify(current[key]) === JSON.stringify(next)) continue;
    apply[key] = next;
    if (base && key in base && JSON.stringify(base[key]) !== JSON.stringify(current[key])) {
      overwritten.push(key);
    }
  }
  return { apply, overwritten };
}

/**
 * Qué hace el servidor en cada conflicto del spec. Ninguno rechaza una venta que ya ocurrió.
 */
export const CONFLICT_RULES = {
  lastUnit: "Se aceptan las dos ventas; el stock queda negativo y aparece en Avisos",
  priceChangedOffline: "La venta queda con el precio que tenía el dispositivo",
  concurrentEdit:
    "Gana el último cambio, campo por campo, con la hora del servidor; queda en Actividad",
  creditOverLimitOffline: "La venta se acepta y el dueño recibe un aviso",
  duplicateBarcode: "El código queda en el producto original y va a Avisos para unir los productos",
  shiftClosedOffline: "El servidor recalcula el cierre y avisa si no coincide",
} as const;
