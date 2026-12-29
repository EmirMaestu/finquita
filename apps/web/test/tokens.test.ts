import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("patio-ui"))
  .map((f) => ({ name: f, code: readFileSync(join(SRC, f), "utf8") }));

/** Papel, códigos para escanear y visor de la cámara: blanco y negro a propósito. */
const PLAIN = [
  "app/theme.ts",
  "pages/products/CodeSheetPage.tsx",
  "pages/products/ShelfLabelsPage.tsx",
  "pages/sell/PaymentDialog.tsx",
  "pages/settings/SettingsPage.tsx",
  "scan/CameraScanner.tsx",
  "ui/Ean13.tsx",
];

describe("colores de la app", () => {
  it("ninguna pantalla usa un color suelto: solo los nombres del tema", () => {
    const loose =
      /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=["'\s\]])|\b(?:bg|text|border|fill|stroke|ring|outline)-(?:white|black|(?:red|green|gray|amber|blue|yellow|stone|slate|zinc|emerald|lime)-\d+)\b/gi;
    const found = files
      .filter((f) => !PLAIN.includes(f.name))
      .flatMap((f) => (f.code.match(loose) ?? []).map((m) => `${f.name}: ${m}`));
    expect(found).toEqual([]);
  });

  it("nada pregunta con las ventanas del navegador", () => {
    const found = files.filter((f) => /window\.(confirm|alert|prompt)\(/.test(f.code));
    expect(found.map((f) => f.name)).toEqual([]);
  });
});

type Rgba = [number, number, number, number];
const css = readFileSync(join(SRC, "patio-ui/css/patio.css"), "utf8");
/** Los tokens de color de un bloque del kit ("[data-theme=dark]"). */
function tokens(selector: RegExp): Record<string, string> {
  const at = css.search(selector);
  expect(at, String(selector)).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries(
    [...body.matchAll(/--pui-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? "", (m[2] ?? "").trim()]),
  );
}
function parse(v: string): Rgba {
  const hex = v.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).concat(1) as Rgba;
  const n = v.match(/[\d.]+/g)?.map(Number) ?? [];
  return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
}
const over = (a: Rgba, b: Rgba): Rgba =>
  [0, 1, 2].map((i) => (a[i] ?? 0) * a[3] + (b[i] ?? 0) * (1 - a[3])).concat(1) as Rgba;
const lum = (c: Rgba) => {
  const [r = 0, g = 0, b = 0] = c.slice(0, 3).map((x) => {
    const s = x / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Texto sobre fondo, como se usan en las pantallas (nombres del kit). */
const PAIRS: [string, string][] = [
  ...["fg", "fg-2", "fg-3", "ink", "ok", "danger", "info", "on-warn-soft"].flatMap((t) =>
    ["bg", "surface"].map((b) => [t, b] as [string, string]),
  ),
  ["fg-3", "bg-soft"],
  ["fg-2", "fog"],
  ["fg-3", "fog"],
  ["on-accent", "accent"],
  ["on-ink", "ink"],
  ["on-mist", "mist"],
  ["on-danger", "danger"],
  ["ok", "ok-soft"],
  ["on-warn-soft", "warn-soft"],
  ["danger", "danger-soft"],
  ["info", "info-soft"],
];

describe.each([
  ["claro", /^\s*:root[^{]*\{/m],
  ["oscuro", /\[data-theme="?dark"?\][^{]*\{/],
])("contraste en %s (AA: 4,5 a 1)", (_name, selector) => {
  it.each(PAIRS)("%s sobre %s", (fg, bg) => {
    const t = { ...tokens(/^\s*:root[^{]*\{/m), ...tokens(selector) };
    const page = parse(t.surface ?? "");
    const back = over(parse(t[bg] ?? ""), page);
    const front = over(parse(t[fg] ?? ""), back);
    const [a, b] = [lum(front), lum(back)].sort((x, y) => y - x) as [number, number];
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
