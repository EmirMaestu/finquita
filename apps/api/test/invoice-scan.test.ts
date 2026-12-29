import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newId } from "@mostrador/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type JobQueue } from "../src/app";
import { type InvoiceReader, processInvoiceScan } from "../src/domain/invoiceScan";
import { as } from "./helpers/actors";
import { TEST_AUTH } from "./helpers/client";
import { product } from "./helpers/ops";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb();
const sent: { queue: string; data: Record<string, unknown> }[] = [];
const jobs: JobQueue = {
  send: async (queue, data) => {
    sent.push({ queue, data });
    return "job";
  },
};
const app = (withJobs = true) =>
  createApp({ db: ref.t.db, auth: TEST_AUTH, ...(withJobs ? { jobs } : {}) });
const count = async (table: string) =>
  Number(
    (
      (await ref.t.db.execute(sql.raw(`select count(*)::int as n from "${table}"`))) as unknown as {
        n: number;
      }[]
    )[0]?.n ?? 0,
  );

const KEY = process.env.ANTHROPIC_API_KEY;
beforeAll(async () => {
  process.env.FILES_DIR = await mkdtemp(join(tmpdir(), "mostrador-scan-"));
});
afterAll(() => {
  if (KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = KEY;
});

/** Lo que "leería" el modelo de la foto de un remito de Distribuidora Andina. */
const simulated: InvoiceReader = async (file) => {
  expect(file.mediaType).toBe("image/jpeg");
  return {
    supplierName: "DISTRIBUIDORA ANDINA",
    supplierCuit: null,
    invoiceNumber: "0003-00012345",
    date: "2026-10-03",
    total: 79800,
    lines: [
      { description: "Coca Cola 2.25", supplierCode: "CC-225", qty: 12, unitCost: 3400 },
      { description: "Yerba Playadito 1 kg", supplierCode: null, qty: 6, unitCost: 5000 },
      { description: "Alfajor Triple Misterioso", supplierCode: "AT-9", qty: 24, unitCost: 300 },
    ],
  };
};

describe("factura por foto", () => {
  it("sin clave del modelo, no está disponible", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const carlos = await as(app(), ref.t.db, "carlos");
    expect((await carlos.get("/api/receipt-scans/available")).body).toEqual({ available: false });
    expect((await carlos.post("/api/receipt-scans", { fileId: newId() })).status).toBe(503);
  });

  it("con la respuesta del modelo simulada arma la recepción y no confirma nada sola", async () => {
    process.env.ANTHROPIC_API_KEY = "clave-de-prueba";
    const carlos = await as(app(), ref.t.db, "carlos");
    expect((await carlos.get("/api/receipt-scans/available")).body).toEqual({ available: true });
    const fileId = newId();
    const up = await app().request(`http://localhost/api/files/${fileId}`, {
      method: "PUT",
      headers: {
        "content-type": "image/jpeg",
        "x-device-token": carlos.deviceToken ?? "",
        authorization: `Bearer ${carlos.pinToken}`,
      },
      body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]),
    });
    expect(up.status).toBe(200);

    const receiptsBefore = await count("receipts");
    const movesBefore = await count("stock_movements");
    const r = await carlos.post("/api/receipt-scans", { fileId });
    expect(r.status).toBe(201);
    expect(sent.at(-1)).toEqual({ queue: "invoice-scan", data: { scanId: r.body.id } });
    expect((await carlos.get(`/api/receipt-scans/${r.body.id}`)).body.status).toBe("pending");

    // El worker hace el trabajo (acá, con el modelo simulado).
    await processInvoiceScan(ref.t.db, r.body.id, simulated);
    const done = (await carlos.get(`/api/receipt-scans/${r.body.id}`)).body;
    expect(done.status).toBe("done");
    expect(done.result).toMatchObject({
      supplierName: "Distribuidora Andina",
      invoiceNumber: "0003-00012345",
      totalCents: 7_980_000,
    });
    expect(done.result.lines).toMatchObject([
      { productId: product("coca"), match: "code", qty: 12, unitCostCents: 340_000 },
      { productId: product("yerba"), match: "name", qty: 6, unitCostCents: 500_000 },
      { productId: null, match: null, description: "Alfajor Triple Misterioso" },
    ]);
    // Nada confirmado: ni recepción ni stock.
    expect(await count("receipts")).toBe(receiptsBefore);
    expect(await count("stock_movements")).toBe(movesBefore);

    // Quien no ve costos no los recibe.
    const nico = await as(app(), ref.t.db, "nico");
    const seen = (await nico.get(`/api/receipt-scans/${r.body.id}`)).body;
    expect(seen.result.totalCents).toBeNull();
    expect(seen.result.lines[0].unitCostCents).toBeNull();
  });

  it("si el modelo falla, la lectura queda con el error", async () => {
    process.env.ANTHROPIC_API_KEY = "clave-de-prueba";
    const carlos = await as(app(), ref.t.db, "carlos");
    const r = await carlos.post("/api/receipt-scans", { fileId: newId() });
    await processInvoiceScan(ref.t.db, r.body.id, simulated);
    const got = (await carlos.get(`/api/receipt-scans/${r.body.id}`)).body;
    expect(got).toMatchObject({ status: "error", error: "No está la foto del comprobante" });
  });
});
