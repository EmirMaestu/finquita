import { describe, expect, it } from "vitest";
import { ean13CheckDigit, internalBarcode } from "./barcode";
import {
  DEFAULT_SCALE,
  parseScaleLabel,
  parseScaleLine,
  readStableWeight,
  type SerialLike,
  validScalePrefix,
} from "./scale";

const ean = (first12: string) => first12 + ean13CheckDigit(first12);

describe("etiquetas de balanza", () => {
  const weight = { ...DEFAULT_SCALE.labels, prefixes: ["21"], pluDigits: 5 as const };

  it("peso: prefijo 21, PLU 01042 y 0,350 kg", () => {
    expect(parseScaleLabel(ean("210104200350"), weight)).toEqual({
      plu: "1042",
      kind: "weight",
      kg: 0.35,
    });
  });

  it("importe en pesos o con centavos", () => {
    const price = { ...weight, prefixes: ["22"], value: "price" as const };
    expect(parseScaleLabel(ean("220104203375"), price)).toEqual({
      plu: "1042",
      kind: "price",
      priceCents: 337500,
    });
    expect(parseScaleLabel(ean("220104203375"), { ...price, priceDecimals: 2 })).toEqual({
      plu: "1042",
      kind: "price",
      priceCents: 3375,
    });
  });

  it("no choca con los códigos internos de la planilla ni con otros prefijos", () => {
    const internal = internalBarcode(1042);
    expect(internal.startsWith("20")).toBe(true);
    expect(parseScaleLabel(internal, { ...weight, prefixes: ["20", "21"] })).toBeNull();
    expect(parseScaleLabel(ean("230104200350"), weight)).toBeNull();
    // Verificador equivocado.
    expect(parseScaleLabel("2101042003500", weight)).toBeNull();
    expect(validScalePrefix("20")).toBe(false);
    expect(validScalePrefix("21")).toBe(true);
    expect(validScalePrefix("30")).toBe(false);
  });
});

describe("lectura de la balanza", () => {
  it("entiende los formatos comunes", () => {
    expect(parseScaleLine("ST,GS,+0.350kg")).toEqual({ kg: 0.35, stable: true });
    expect(parseScaleLine("US,NT, 0.352 kg")).toEqual({ kg: 0.352, stable: false });
    expect(parseScaleLine("  0,750 kg")).toEqual({ kg: 0.75, stable: true });
    expect(parseScaleLine("350 g")).toEqual({ kg: 0.35, stable: true });
    expect(parseScaleLine("")).toBeNull();
    expect(parseScaleLine("ERROR")).toBeNull();
  });

  /** Un puerto simulado: manda las líneas de a pedazos y guarda lo que se le escribe. */
  function fakePort(chunks: string[]) {
    const written: string[] = [];
    const enc = new TextEncoder();
    const port: SerialLike = {
      readable: new ReadableStream<Uint8Array>({
        async start(c) {
          for (const ch of chunks) {
            await new Promise((r) => setTimeout(r, 1));
            c.enqueue(enc.encode(ch));
          }
        },
      }),
      writable: new WritableStream<Uint8Array>({
        write(b) {
          written.push(new TextDecoder().decode(b));
        },
      }),
    };
    return { port, written };
  }

  it("espera dos lecturas estables iguales y manda el comando si hace falta", async () => {
    const { port, written } = fakePort([
      "US,GS,+0.2",
      "10kg\r\nUS,GS,+0.348kg\r\n",
      "ST,GS,+0.350kg\r\n",
      "ST,GS,+0.350kg\r\nST,GS,+0.351kg\r\n",
    ]);
    expect(await readStableWeight(port, { command: "P" })).toBe(0.35);
    expect(written).toEqual(["P\r\n"]);
  });

  it("entiende las tramas con inicio y fin (STX y ETX)", async () => {
    const { port } = fakePort(["\u0002ST,GS,+0.500kg\u0003\u0002ST,", "GS,+0.500kg\u0003"]);
    expect(await readStableWeight(port)).toBe(0.5);
  });

  it("falla si no llega un peso estable a tiempo o marca 0", async () => {
    const slow = fakePort(["US,GS,+0.100kg\r\n"]);
    await expect(readStableWeight(slow.port, { timeoutMs: 50 })).rejects.toThrow(
      "La balanza no mandó un peso estable",
    );
    const zero = fakePort(["ST,GS,+0.000kg\r\nST,GS,+0.000kg\r\n"]);
    await expect(readStableWeight(zero.port)).rejects.toThrow("marca 0");
  });
});
