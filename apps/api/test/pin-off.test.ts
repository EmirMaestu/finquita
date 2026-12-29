import { newId } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { alerts, auditLog, customers, members } from "../src/db/schema/index";
import { MAC_TOKEN, memberId, withPassword } from "./helpers/actors";
import { TEST_AUTH, TestClient } from "./helpers/client";
import { customer, op, openShift, REGISTER, saleOf } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

// El PIN viene apagado de fábrica (spec-cambios C1).
const ref = useSeededDb({ pin: false });
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH });
const push = (c: TestClient, ops: unknown[]) =>
  c.post("/api/sync/push", { deviceNow: new Date().toISOString(), ops });
const kinds = async (kind: string) =>
  ref.t.db
    .select()
    .from(alerts)
    .where(eq(alerts.kind, kind as never));
const actions = async (action: string) =>
  ref.t.db.select().from(auditLog).where(eq(auditLog.action, action));

async function owner() {
  const c = new TestClient(app());
  const r = await c.signUp("carlos@laesquina.example", "carlos-clave-1", "Carlos Díaz");
  expect(r.status).toBe(200);
  return c;
}

/** Tomás entra con su contraseña, abre la caja y vende. */
async function sold(extra: Parameters<typeof saleOf>[2] = {}) {
  const tomas = await withPassword(app(), ref.t.db, "tomas");
  const shiftId = newId();
  const sale = saleOf(shiftId, [{ key: "cerveza", qty: 2 }], { tendered: 460_000, ...extra });
  const r = await push(tomas, [openShift(shiftId), op("sale.create", sale)]);
  expect(r.body.results.map((x: { status: string }) => x.status)).toEqual(["applied", "applied"]);
  return { tomas, shiftId, sale };
}

describe("PIN apagado (por defecto)", () => {
  it("todos entran con usuario y contraseña; el ingreso con PIN no se ofrece", async () => {
    const anon = new TestClient(app());
    expect((await anon.get("/api/login/options")).body).toEqual({ pin: false, patio: false });

    const wrong = await anon.post("/api/login", { identifier: "tomas", password: "otra-cosa" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.message).toBe("El usuario o la contraseña no son correctos.");

    const tomas = await withPassword(app(), ref.t.db, "tomas");
    const me = await tomas.get("/api/me");
    expect(me.body).toMatchObject({
      member: { name: "Tomás", username: "tomas" },
      via: "password",
      pinEnabled: false,
      needsPin: false,
    });
    expect(me.body.permissions.void_sale).toBe("notice");
    expect(me.body.permissions.cash_movement).toBe("notice");
    expect(me.body.permissions.change_prices).toBe("deny");

    const pin = new TestClient(app());
    pin.deviceToken = MAC_TOKEN;
    const r = await pin.post("/api/pin/login", { memberId: memberId("tomas"), pin: "4567" });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("pin_off");
  });

  it("Tomás anula una venta sin PIN: queda en Actividad y el dueño ve el aviso", async () => {
    const { tomas, sale } = await sold();
    const r = await push(tomas, [
      op("sale.void", { saleId: sale.id, reason: "Se equivocó de producto" }),
    ]);
    expect(r.body.results[0]).toMatchObject({ status: "applied" });

    const [entry] = await actions("sale.voided");
    expect(entry).toMatchObject({ memberId: memberId("tomas"), note: "Se equivocó de producto" });
    expect(entry?.authorizedBy).toBeNull();

    const carlos = await owner();
    const list = await carlos.get("/api/alerts");
    const voided = list.body.items.find((a: { kind: string }) => a.kind === "sale_voided");
    expect(voided.title).toMatch(/^Venta 004187 anulada/);
  });

  it("devolución, retiro y cajón sin venta van con aviso", async () => {
    const { tomas, shiftId, sale } = await sold();
    const line = sale.lines[0];
    const r = await push(tomas, [
      op("sale.return", {
        id: newId(),
        saleId: sale.id,
        reason: "faulty",
        refundMethod: "cash",
        shiftId,
        lines: [
          {
            id: newId(),
            saleLineId: line?.id ?? "",
            qty: 1,
            totalCents: 230_000,
            destination: "waste",
          },
        ],
        totalCents: 230_000,
      }),
      op("cash.movement", {
        id: newId(),
        shiftId,
        kind: "withdrawal",
        amountCents: 1_000_000,
        reason: "Retiro para el banco",
      }),
      op("cash.drawer_open", { id: newId(), registerId: REGISTER, shiftId }),
    ]);
    expect(r.body.results.map((x: { status: string }) => x.status)).toEqual([
      "applied",
      "applied",
      "applied",
    ]);
    expect((await kinds("sale_returned"))[0]?.title).toBe("Devolución de $ 2.300 · venta 004187");
    expect((await kinds("cash_withdrawal"))[0]?.title).toBe("Retiro de caja: $ 10.000");
    expect((await kinds("drawer_opened"))[0]?.body).toBe("Tomás abrió el cajón.");
    expect(await actions("sale.returned")).toHaveLength(1);
    expect(await actions("cash.movement")).toHaveLength(1);
    expect(await actions("cash.drawer_opened")).toHaveLength(1);
  });

  it("descuento sobre el tope y fiado sobre el límite se hacen igual y avisan", async () => {
    const tomas = await withPassword(app(), ref.t.db, "tomas");
    const shiftId = newId();
    const disc = saleOf(shiftId, [{ key: "cerveza", qty: 2 }], { tendered: 230_000 });
    // 50 % de descuento: el tope es 10 %.
    disc.discountCents = 230_000;
    disc.totalCents = 230_000;
    disc.changeCents = 0;
    const [rosa] = await ref.t.db
      .select()
      .from(customers)
      .where(eq(customers.id, customer("rosa")));
    const fiado = saleOf(
      shiftId,
      [{ key: "cerveza", qty: 2 }],
      { method: "account", customerId: customer("rosa") },
      4188,
    );
    // Lo lleva por encima del límite.
    fiado.lines[0] = {
      ...(fiado.lines[0] as (typeof fiado.lines)[0]),
      qty: 100,
      totalCents: 23_000_000,
    };
    fiado.subtotalCents = 23_000_000;
    fiado.totalCents = 23_000_000;
    (fiado.payments[0] as { amountCents: number }).amountCents = 23_000_000;
    const r = await push(tomas, [
      openShift(shiftId),
      op("sale.create", disc),
      op("sale.create", fiado),
    ]);
    expect(
      r.body.results.map((x: { status: string; reason?: string }) => x.reason ?? x.status),
    ).toEqual(["applied", "applied", "applied"]);
    expect((await kinds("discount_over_cap"))[0]?.title).toBe(
      "Descuento de $ 2.300 en la venta 004187",
    );
    const [over] = await kinds("credit_over_limit");
    expect(over?.title).toBe(`${rosa?.name}: fiado sobre el límite`);
    expect(await actions("credit.over_limit")).toHaveLength(1);
  });

  it("si el dueño se la quita a una persona, no la puede hacer", async () => {
    const { tomas, sale } = await sold();
    const carlos = await owner();
    const p = await carlos.put(`/api/members/${memberId("tomas")}/permissions`, {
      void_sale: "deny",
    });
    expect(p.status).toBe(200);
    expect((await tomas.get("/api/me")).body.permissions.void_sale).toBe("deny");
    const r = await push(tomas, [op("sale.void", { saleId: sale.id, reason: "Prueba" })]);
    expect(r.body.results[0]).toMatchObject({ status: "rejected" });
  });

  it("el dueño carga a alguien con usuario y contraseña, y entra", async () => {
    const carlos = await owner();
    const r = await carlos.post("/api/members", {
      name: "Sofía",
      role: "cashier",
      username: "Sofi",
      password: "sofia-clave",
    });
    expect(r.status).toBe(201);
    const sofi = new TestClient(app());
    expect(
      (await sofi.post("/api/login", { identifier: "sofi", password: "sofia-clave" })).status,
    ).toBe(200);
    expect((await sofi.get("/api/me")).body.member).toMatchObject({
      name: "Sofía",
      role: "cashier",
    });

    // Se la cambia.
    const pw = await carlos.put(`/api/members/${r.body.id}/password`, {
      password: "otra-clave-1",
    });
    expect(pw.status).toBe(200);
    const again = new TestClient(app());
    expect(
      (await again.post("/api/login", { identifier: "sofi", password: "sofia-clave" })).status,
    ).toBe(401);
    expect(
      (await again.post("/api/login", { memberId: r.body.id, password: "otra-clave-1" })).status,
    ).toBe(200);
  });

  it("al prender el PIN vuelve a pedirse, y a quien no tiene PIN se le pide definirlo", async () => {
    const carlos = await owner();
    expect((await carlos.put("/api/settings/features", { pin: true })).status).toBe(200);
    const tomas = await withPassword(app(), ref.t.db, "tomas");
    const me = await tomas.get("/api/me");
    expect(me.body.permissions.void_sale).toBe("pin");
    expect(me.body).toMatchObject({ pinEnabled: true, needsPin: false });
    expect((await carlos.get("/api/login/options")).body).toEqual({ pin: true, patio: false });
    await ref.t.db
      .update(members)
      .set({ pinHash: null })
      .where(eq(members.id, memberId("tomas")));
    expect((await tomas.get("/api/me")).body.needsPin).toBe(true);
  });
});
