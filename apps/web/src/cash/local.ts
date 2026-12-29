import {
  assertOp,
  newId,
  type OpPayload,
  type RemoveReason,
  type ShiftSummary,
  summarizeShift,
} from "@mostrador/shared";
import { api, OfflineError } from "../data/api";
import { localDb } from "../data/db";
import type { LocalCashMove, LocalShift } from "../data/types";
import { syncClient, syncEngine } from "../sync";
import { bumpLocalVersion } from "../sync/status";

/** La caja de este dispositivo (Caja 1 si no tiene una asignada). */
export async function deviceRegisterId(preferred?: string | null): Promise<string | null> {
  const db = localDb();
  if (preferred && (await db.registers.get(preferred))) return preferred;
  const regs = await db.registers.toArray();
  regs.sort((a, b) => Number(a.number) - Number(b.number));
  return (regs[0]?.id as string | undefined) ?? preferred ?? null;
}

export async function openShiftOf(registerId: string): Promise<LocalShift | null> {
  const list = await localDb().shifts.where("registerId").equals(registerId).toArray();
  return (
    list.filter((s) => s.status === "open").sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1))[0] ??
    null
  );
}

export async function lastClosedOf(registerId: string): Promise<LocalShift | null> {
  const list = await localDb().shifts.where("registerId").equals(registerId).toArray();
  return (
    list
      .filter((s) => s.status === "closed")
      .sort((a, b) => ((a.closedAt ?? "") < (b.closedAt ?? "") ? 1 : -1))[0] ?? null
  );
}

/** Abrir turno: queda abierto en el dispositivo al instante y viaja por la cola. */
export async function openShiftLocal(a: {
  memberId: string;
  registerId: string;
  openingFloatCents: number;
  counts?: Record<string, number> | null;
  note?: string | null;
}): Promise<string> {
  const shiftId = newId();
  const at = new Date().toISOString();
  const payload: OpPayload<"cash.shift_open"> = {
    shiftId,
    registerId: a.registerId,
    openingFloatCents: a.openingFloatCents,
    counts: a.counts ?? null,
    note: a.note ?? null,
  };
  // Lo que el servidor va a rechazar no se da por hecho ni un segundo.
  assertOp("cash.shift_open", payload);
  await localDb().shifts.put({
    id: shiftId,
    registerId: a.registerId,
    memberId: a.memberId,
    status: "open",
    openedAt: at,
    openingFloatCents: a.openingFloatCents,
    closedAt: null,
    leftFloatCents: null,
  });
  await syncClient().enqueue({
    opId: newId(),
    type: "cash.shift_open",
    memberId: a.memberId,
    deviceAt: at,
    payload,
  });
  bumpLocalVersion();
  void syncEngine().kick();
  return shiftId;
}

export type ManualMove = {
  shiftId: string;
  kind: "withdrawal" | "expense" | "income" | "supplier_payment";
  amountCents: number;
  reason: string;
  category?: "cleaning" | "freight" | "maintenance" | "salary_advance" | "other" | null;
  note?: string | null;
  invoiceId?: string | null;
  photoId?: string | null;
};

/** Retiro, gasto, ingreso o pago a proveedor (con quién autorizó, si hizo falta PIN). */
export async function addCashMoveLocal(
  memberId: string,
  m: ManualMove,
  auth?: { memberId: string; name: string } | null,
) {
  const id = newId();
  const opId = newId();
  const at = new Date().toISOString();
  const sign = m.kind === "income" ? 1 : -1;
  const payload: OpPayload<"cash.movement"> = {
    id,
    shiftId: m.shiftId,
    kind: m.kind,
    amountCents: m.amountCents,
    reason: m.reason,
    category: m.category ?? null,
    note: m.note ?? null,
    invoiceId: m.invoiceId ?? null,
    photoId: m.photoId ?? null,
  };
  assertOp("cash.movement", payload);
  await localDb().cashMoves.put({
    id,
    shiftId: m.shiftId,
    kind: m.kind,
    method: "cash",
    amountCents: sign * m.amountCents,
    reason: m.reason,
    category: m.category ?? null,
    memberId,
    authorizedByName: auth?.name ?? null,
    at,
    opId,
    source: "local",
  });
  await syncClient().enqueue({
    opId,
    type: "cash.movement",
    memberId,
    authorizedBy: auth?.memberId ?? null,
    deviceAt: at,
    payload,
  });
  bumpLocalVersion();
  void syncEngine().kick();
}

/** Abrir el cajón sin venta: queda en Actividad (y con el PIN apagado, avisa al dueño). */
export async function drawerOpenLocal(
  memberId: string,
  registerId: string,
  shiftId: string | null,
  auth?: { memberId: string; name: string } | null,
) {
  await syncClient().enqueue({
    opId: newId(),
    type: "cash.drawer_open",
    memberId,
    authorizedBy: auth?.memberId ?? null,
    deviceAt: new Date().toISOString(),
    payload: { id: newId(), registerId, shiftId },
  });
  void syncEngine().kick();
}

/** Ítem quitado de la venta con su motivo: va a Actividad y al reporte de caja. */
export async function lineRemovedLocal(
  memberId: string,
  registerId: string,
  shiftId: string | null,
  l: {
    productId: string | null;
    description: string;
    qty: number;
    totalCents: number;
    reason: RemoveReason;
  },
) {
  await syncClient().enqueue({
    opId: newId(),
    type: "sale.line_removed",
    memberId,
    deviceAt: new Date().toISOString(),
    payload: { id: newId(), registerId, shiftId, ...l },
  });
  void syncEngine().kick();
}

type ServerShift = {
  shift: {
    id: string;
    openingFloatCents: number;
    memberName: string;
    registerName: string;
    toleranceCents: number;
    status: string;
    openedAt: string;
  };
  movements: (Omit<LocalCashMove, "at" | "source" | "shiftId"> & {
    createdAt: string;
    shiftId: string;
  })[];
};

export type ShiftView = {
  summary: ShiftSummary;
  moves: LocalCashMove[];
  offline: boolean;
  registerName: string;
  memberName: string;
  toleranceCents: number;
};

/**
 * El turno como lo ve el dispositivo: lo que dice el servidor más lo propio que todavía
 * está en la cola. Sin conexión, la última copia del servidor más lo local.
 */
export async function loadShiftView(shift: LocalShift): Promise<ShiftView> {
  const db = localDb();
  let offline = false;
  let meta = { registerName: "Caja", memberName: "", toleranceCents: 50000 };
  // La apertura viaja por la cola: hasta que llegue, el servidor no conoce el turno (404).
  const stillOpening = await db.queue
    .where("type")
    .equals("cash.shift_open")
    .filter((q) => (q.op.payload as { shiftId?: string }).shiftId === shift.id)
    .count();
  try {
    if (stillOpening) throw new OfflineError();
    const r = await api<ServerShift>(`/api/shifts/${shift.id}`);
    meta = {
      registerName: r.shift.registerName,
      memberName: r.shift.memberName,
      toleranceCents: r.shift.toleranceCents,
    };
    await db.transaction("rw", db.cashMoves, db.meta, async () => {
      await db.cashMoves
        .where("shiftId")
        .equals(shift.id)
        .filter((m) => m.source === "server")
        .delete();
      await db.cashMoves.bulkPut(
        r.movements.map((m) => ({ ...m, at: m.createdAt, source: "server" as const, opId: null })),
      );
      await db.setMeta(`shift.meta:${shift.id}`, meta);
    });
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    offline = true;
    meta = (await db.getMeta<typeof meta>(`shift.meta:${shift.id}`)) ?? meta;
  }
  const queued = new Set((await db.queue.toArray()).map((q) => q.opId));
  const all = await db.cashMoves.where("shiftId").equals(shift.id).toArray();
  const serverIds = new Set(all.filter((m) => m.source === "server").map((m) => m.id));
  // Lo local que ya llegó al servidor se ve una sola vez.
  const moves = all
    .filter((m) => m.source === "server" || (m.opId && queued.has(m.opId) && !serverIds.has(m.id)))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  return { summary: summarizeShift(shift.openingFloatCents, moves), moves, offline, ...meta };
}

/**
 * Cierre: el dispositivo calcula con lo que sabe y el servidor recalcula al sincronizar
 * (si no coincide, avisa). El turno queda cerrado en la copia local al instante.
 */
export async function closeShiftLocal(a: {
  memberId: string;
  shiftId: string;
  countedCashCents: number;
  counts: Record<string, number> | null;
  otherMedia: Record<string, { counted: number; expected: number }>;
  expectedCashCents: number;
  note: string | null;
  leftFloatCents: number;
}) {
  const db = localDb();
  const at = new Date().toISOString();
  const payload: OpPayload<"cash.shift_close"> = {
    shiftId: a.shiftId,
    countedCashCents: a.countedCashCents,
    counts: a.counts,
    otherMedia: a.otherMedia,
    expectedCashCents: a.expectedCashCents,
    differenceCents: a.countedCashCents - a.expectedCashCents,
    note: a.note,
    leftFloatCents: a.leftFloatCents,
    withdrawnCents: Math.max(0, a.countedCashCents - a.leftFloatCents),
  };
  assertOp("cash.shift_close", payload);
  const shift = await db.shifts.get(a.shiftId);
  if (shift)
    await db.shifts.put({
      ...shift,
      status: "closed",
      closedAt: at,
      leftFloatCents: a.leftFloatCents,
    });
  await syncClient().enqueue({
    opId: newId(),
    type: "cash.shift_close",
    memberId: a.memberId,
    deviceAt: at,
    payload,
  });
  bumpLocalVersion();
  void syncEngine().kick();
}
