import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { invoiceScans, products, supplierProducts, suppliers } from "../db/schema/index";
import { filesDir } from "../routes/files";

/** Lo que el modelo lee de la factura o el remito (montos en pesos, como están impresos). */
export const InvoiceExtraction = z.object({
  supplierName: z.string().nullable(),
  supplierCuit: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  date: z.string().nullable(),
  total: z.number().nullable(),
  lines: z.array(
    z.object({
      description: z.string(),
      supplierCode: z.string().nullable(),
      qty: z.number(),
      unitCost: z.number().nullable(),
    }),
  ),
});
export type InvoiceExtraction = z.infer<typeof InvoiceExtraction>;

export type InvoiceFile = { data: Uint8Array; mediaType: string };

/** Quien lee la foto: el modelo de visión (o uno simulado en los tests). */
export type InvoiceReader = (file: InvoiceFile) => Promise<InvoiceExtraction>;

/** La clave del modelo de visión: sin ella, "Cargar desde foto" no aparece. */
export const invoiceAiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

const PROMPT = `Es una factura o un remito de un proveedor de un almacén de Argentina.
Extraé los datos tal como están impresos:
- supplierName: el nombre del proveedor (no el del cliente).
- supplierCuit: el CUIT del proveedor, si figura.
- invoiceNumber: el número de comprobante (por ejemplo 0003-00012345).
- date: la fecha del comprobante en formato AAAA-MM-DD.
- total: el total final en pesos.
- lines: un renglón por producto, con la descripción, el código del proveedor si lo trae,
  la cantidad en unidades (si viene por bulto, multiplicá por las unidades del bulto cuando
  esté claro) y el costo unitario final en pesos (con descuentos e IVA, si se puede saber).
Si algo no se lee o no está, poné null. No inventes renglones.`;

/** Lector con Claude (visión y salida estructurada). */
export function claudeInvoiceReader(
  apiKey = process.env.ANTHROPIC_API_KEY,
  model = process.env.INVOICE_AI_MODEL || "claude-opus-5-5",
): InvoiceReader {
  const client = new Anthropic({ apiKey });
  return async (file) => {
    const data = Buffer.from(file.data).toString("base64");
    const source =
      file.mediaType === "application/pdf"
        ? ({
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data },
          } as const)
        : ({
            type: "image",
            source: {
              type: "base64",
              media_type: file.mediaType as "image/jpeg" | "image/png" | "image/webp",
              data,
            },
          } as const);
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      messages: [{ role: "user", content: [source, { type: "text", text: PROMPT }] }],
      output_config: { format: zodOutputFormat(InvoiceExtraction) },
    });
    if (response.stop_reason === "refusal")
      throw new Error("El modelo no pudo leer el comprobante");
    if (!response.parsed_output) throw new Error("No se pudo leer el comprobante");
    return response.parsed_output;
  };
}

export type ScanLine = {
  description: string;
  supplierCode: string | null;
  qty: number;
  unitCostCents: number | null;
  /** El producto relacionado (null: "Producto nuevo", para dar de alta). */
  productId: string | null;
  productName: string | null;
  match: "code" | "name" | null;
};

export type ScanResult = {
  supplierId: string | null;
  supplierName: string | null;
  invoiceNumber: string | null;
  date: string | null;
  totalCents: number | null;
  lines: ScanLine[];
};

const cents = (pesos: number | null) => (pesos === null ? null : Math.round(pesos * 100));
const digits = (s: string | null) => (s ?? "").replace(/\D/g, "");

/**
 * Relaciona lo leído con lo que hay: el proveedor por CUIT o nombre y cada renglón por el
 * código del proveedor o por el nombre del producto. No crea ni confirma nada.
 */
export async function matchExtraction(db: Db, x: InvoiceExtraction): Promise<ScanResult> {
  const all = await db.select().from(suppliers).where(isNull(suppliers.deletedAt));
  const cuit = digits(x.supplierCuit);
  const name = (x.supplierName ?? "").trim().toLowerCase();
  const supplier =
    (cuit && all.find((s) => digits(s.cuit) === cuit)) ||
    (name &&
      all.find(
        (s) =>
          s.name.toLowerCase() === name ||
          (s.legalName ?? "").toLowerCase() === name ||
          name.includes(s.name.toLowerCase()),
      )) ||
    null;

  const lines: ScanLine[] = [];
  for (const l of x.lines) {
    let hit: { id: string; name: string } | null = null;
    let match: ScanLine["match"] = null;
    if (l.supplierCode && supplier) {
      const [sp] = await db
        .select({ id: products.id, name: products.name })
        .from(supplierProducts)
        .innerJoin(products, eq(products.id, supplierProducts.productId))
        .where(
          and(
            eq(supplierProducts.supplierId, supplier.id),
            eq(supplierProducts.supplierCode, l.supplierCode.trim()),
            isNull(products.deletedAt),
          ),
        );
      if (sp) {
        hit = sp;
        match = "code";
      }
    }
    if (!hit) {
      const d = l.description.trim();
      const [p] = await db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(
          and(
            isNull(products.deletedAt),
            or(ilike(products.name, d), ilike(products.name, `${d}%`)),
          ),
        )
        .limit(1);
      if (p) {
        hit = p;
        match = "name";
      }
    }
    lines.push({
      description: l.description,
      supplierCode: l.supplierCode,
      qty: l.qty,
      unitCostCents: cents(l.unitCost),
      productId: hit?.id ?? null,
      productName: hit?.name ?? null,
      match,
    });
  }
  return {
    supplierId: supplier ? supplier.id : null,
    supplierName: supplier ? supplier.name : x.supplierName,
    invoiceNumber: x.invoiceNumber,
    date: x.date,
    totalCents: cents(x.total),
    lines,
  };
}

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

async function loadFile(fileId: string): Promise<InvoiceFile> {
  const dir = filesDir();
  const name = (await readdir(dir).catch(() => [] as string[])).find((f) =>
    f.startsWith(`${fileId}.`),
  );
  if (!name) throw new Error("No está la foto del comprobante");
  const ext = name.split(".").pop() ?? "";
  return { data: new Uint8Array(await readFile(join(dir, name))), mediaType: TYPES[ext] ?? "" };
}

/** El trabajo del worker (pg-boss "invoice-scan"): lee la foto y deja la propuesta. */
export async function processInvoiceScan(db: Db, scanId: string, reader: InvoiceReader) {
  const [scan] = await db.select().from(invoiceScans).where(eq(invoiceScans.id, scanId));
  if (!scan || scan.status !== "pending") return;
  try {
    const extraction = await reader(await loadFile(scan.fileId));
    const result = await matchExtraction(db, extraction);
    await db
      .update(invoiceScans)
      .set({ status: "done", result, updatedAt: new Date() })
      .where(eq(invoiceScans.id, scanId));
  } catch (err) {
    await db
      .update(invoiceScans)
      .set({ status: "error", error: (err as Error).message, updatedAt: new Date() })
      .where(eq(invoiceScans.id, scanId));
  }
}
