/**
 * Balanza (spec-cambios C2): lectura por puerto serie (Web Serial en Chrome de la Mac) y
 * etiquetas de balanza EAN-13 con peso o importe incluido.
 */
import { isValidEan13 } from "./barcode";
import { roundQty } from "./qty";

// ── Etiquetas con peso o importe ─────────────────────────────────────────────

export type ScaleLabelSettings = {
  /** Prefijos de las etiquetas de la balanza (dos dígitos, 21 a 29: el 20 es de los internos). */
  prefixes: string[];
  /** Dígitos del PLU después del prefijo (el resto, hasta el verificador, es el valor). */
  pluDigits: 4 | 5 | 6;
  /** Qué trae el valor: el peso en gramos o el importe. */
  value: "weight" | "price";
  /** Decimales del importe: 0 (pesos) o 2 (con centavos). */
  priceDecimals: 0 | 2;
};

export type ScaleSettings = {
  /** Balanza conectada por USB o serie (Web Serial). */
  serial: boolean;
  baudRate: number;
  /** Lo que hay que mandarle para que mande el peso (vacío si lo manda sola). */
  command: string;
  labels: ScaleLabelSettings & { enabled: boolean };
};

export const DEFAULT_SCALE: ScaleSettings = {
  serial: false,
  baudRate: 9600,
  command: "",
  labels: { enabled: false, prefixes: ["21"], pluDigits: 5, value: "weight", priceDecimals: 0 },
};

/** Los internos de la planilla (T22) son "2" + PLU en 11 dígitos: empiezan con 20. */
export const INTERNAL_PREFIX = "20";

export function validScalePrefix(p: string): boolean {
  return /^2[1-9]$/.test(p);
}

export type ScaleLabel =
  | { plu: string; kind: "weight"; kg: number }
  | { plu: string; kind: "price"; priceCents: number };

/**
 * Lee una etiqueta de balanza: prefijo + PLU + valor + verificador. Devuelve null si el código
 * no es de la balanza (otro prefijo, verificador mal o un código interno).
 */
export function parseScaleLabel(code: string, s: ScaleLabelSettings): ScaleLabel | null {
  if (!isValidEan13(code)) return null;
  const prefix = code.slice(0, 2);
  if (prefix === INTERNAL_PREFIX || !s.prefixes.includes(prefix)) return null;
  const plu = String(Number(code.slice(2, 2 + s.pluDigits)));
  const raw = Number(code.slice(2 + s.pluDigits, 12));
  if (s.value === "weight") return { plu, kind: "weight", kg: roundQty(raw / 1000) };
  return { plu, kind: "price", priceCents: s.priceDecimals === 2 ? raw : raw * 100 };
}

// ── Lectura por puerto serie ─────────────────────────────────────────────────

export type ScaleReading = { kg: number; stable: boolean };

/**
 * Una línea de la balanza a kilos. Entiende los formatos comunes: "ST,GS,+0.350kg",
 * "US,NT, 0.352 kg", "  0,350 kg", "350 g" o un número pelado (kilos con punto o coma).
 * "ST" es estable y "US" inestable; sin indicación, se toma estable.
 */
export function parseScaleLine(line: string): ScaleReading | null {
  const t = line.trim();
  if (!t) return null;
  const m = t.match(/([+-]?\s*\d+(?:[.,]\d+)?)\s*(kg|g)?\b/i);
  if (!m?.[1]) return null;
  let n = Number(m[1].replace(/\s/g, "").replace(",", "."));
  if (Number.isNaN(n)) return null;
  if (m[2]?.toLowerCase() === "g") n /= 1000;
  const stable = !/\bUS\b|\bM\b|inestable/i.test(t);
  return { kg: roundQty(n), stable };
}

/** Lo mínimo de un puerto serie abierto (SerialPort de Web Serial, o uno simulado). */
export type SerialLike = {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

/**
 * Pide el peso (si hace falta mandar un comando) y espera una lectura estable: la que la
 * balanza marca como estable y se repite dos veces. Falla si pasa el tiempo o el peso es 0.
 */
export async function readStableWeight(
  port: SerialLike,
  opts: { command?: string; timeoutMs?: number } = {},
): Promise<number> {
  if (!port.readable) throw new Error("La balanza no está conectada");
  if (opts.command && port.writable) {
    const w = port.writable.getWriter();
    try {
      await w.write(new TextEncoder().encode(`${opts.command}\r\n`));
    } finally {
      w.releaseLock();
    }
  }
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let last: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("La balanza no mandó un peso estable")),
      opts.timeoutMs ?? 3000,
    );
  });
  const read = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Se cortó la conexión con la balanza");
      buffer += decoder.decode(value, { stream: true });
      // STX y ETX (inicio y fin de trama en algunas balanzas) cuentan como fin de línea.
      const lines = [...buffer]
        .map((ch) => (ch === "\u0003" ? "\n" : ch === "\u0002" ? "" : ch))
        .join("")
        .split(/\r\n|\r|\n/);
      buffer = lines.pop() ?? "";
      for (const l of lines) {
        const r = parseScaleLine(l);
        if (!r) continue;
        if (!r.stable) {
          last = null;
          continue;
        }
        if (last !== null && last === r.kg) {
          if (r.kg <= 0) throw new Error("La balanza marca 0: poné el producto");
          return r.kg;
        }
        last = r.kg;
      }
    }
  })();
  try {
    return await Promise.race([read, timeout]);
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
