/**
 * Íconos de la PWA a partir del de la app (patio-ui/iconos/finquita.svg): glifo lima en baldosa
 * bosque. Usa el Chromium de Playwright. Uso: bun apps/web/scripts/make-icons.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const web = join(import.meta.dir, "..");
const svg = readFileSync(join(web, "src/patio-ui/iconos/finquita.svg"), "utf8");
const d = svg.match(/<path d="([^"]+)"/)?.[1];
if (!d) throw new Error("No encontré el dibujo en finquita.svg");

/** `full`: la baldosa llega al borde (el sistema la recorta) y el glifo queda en la zona segura. */
const ICONS = [
  { name: "pwa-192.png", size: 192, full: false },
  { name: "pwa-512.png", size: 512, full: false },
  { name: "pwa-maskable-512.png", size: 512, full: true },
  { name: "apple-touch-icon.png", size: 180, full: true },
  { name: "favicon-64.png", size: 64, full: false },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { name, size, full } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  const box = full ? "-4 -4 56 56" : "0 0 48 48";
  const tile = full
    ? '<rect x="-4" y="-4" width="56" height="56" fill="#163300"/>'
    : '<rect width="48" height="48" rx="11" fill="#163300"/>';
  await page.setContent(
    `<style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${size}" height="${size}">${tile}<path d="${d}" fill="#9fe870"/></svg>`,
  );
  await page.screenshot({ path: join(web, "public", name), omitBackground: true });
}
await browser.close();
