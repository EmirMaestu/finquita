import { expect, type Page, request } from "@playwright/test";
import { E2E } from "./env";

/** El dueño entra con email y contraseña. */
export async function loginOwner(page: Page) {
  await page.goto("/");
  await page.getByLabel("Usuario o email").fill(E2E.owner.email);
  await page.getByLabel("Contraseña").fill(E2E.owner.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("navigation", { name: "Módulos" })).toBeVisible();
}

const counterReady = (page: Page) =>
  expect(
    page
      .getByRole("navigation", { name: "Módulos" })
      .or(page.getByLabel("Escaneá o buscá por nombre"))
      .or(page.getByRole("region", { name: "Abrir turno" }))
      .first(),
  ).toBeVisible();

/** PIN apagado (por defecto): en la Mac del mostrador, alguien entra con usuario y contraseña. */
export async function loginAs(page: Page, who: keyof typeof E2E.team) {
  const u = E2E.team[who];
  await page.addInitScript(
    (token) => localStorage.setItem("mostrador.deviceToken", token),
    E2E.macToken,
  );
  await page.goto("/");
  await page.getByLabel("Usuario o email").fill(u.user);
  await page.getByLabel("Contraseña").fill(u.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  // El cajero entra directo a Vender (modo mostrador, sin la barra de módulos).
  await counterReady(page);
}

/** El dueño cambia una sección de Ajustes por la API (sin pasar por la pantalla). */
export async function putSetting(key: string, value: Record<string, unknown>) {
  const ctx = await request.newContext({
    baseURL: E2E.webUrl,
    extraHTTPHeaders: { origin: E2E.webUrl },
  });
  try {
    const login = await ctx.post("/api/auth/sign-in/email", {
      data: { email: E2E.owner.email, password: E2E.owner.password },
    });
    expect(login.ok()).toBe(true);
    const r = await ctx.put(`/api/settings/${key}`, { data: value });
    expect(r.ok()).toBe(true);
  } finally {
    await ctx.dispose();
  }
}

/** El dueño prende o apaga "PIN en el mostrador" (Ajustes > Funciones) por la API. */
export async function setPin(on: boolean) {
  return putSetting("features", { pin: on });
}

/** Con el PIN prendido: la Mac del mostrador ya está habilitada y entra alguien con su PIN. */
export async function loginWithPin(page: Page, name: string, pin: string) {
  await page.addInitScript(
    (token) => localStorage.setItem("mostrador.deviceToken", token),
    E2E.macToken,
  );
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(`^${name.charAt(0)} ${name} `) }).click();
  for (const d of pin) await page.getByRole("button", { name: d, exact: true }).click();
  await counterReady(page);
}

/**
 * Simula la pistola USB: los dígitos y Enter de un tirón, como los manda el lector
 * (con keyboard.type de Playwright cada tecla espera la respuesta del navegador).
 */
export async function scanWithGun(page: Page, code: string) {
  await page.evaluate(async (c) => {
    // Primero, que la página termine de pintar: con el hilo ocupado, los eventos de la prueba
    // salen espaciados (la pistola real no tiene ese problema: el sistema les pone la hora).
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    for (const key of [...c, "Enter"]) {
      const target = document.activeElement ?? document.body;
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
  }, code);
}

/** Llama a la API desde la página, con los tokens del dispositivo y del PIN. */
export async function apiFromPage<T = unknown>(page: Page, path: string): Promise<T> {
  return page.evaluate(async (p) => {
    const headers: Record<string, string> = {};
    const d = localStorage.getItem("mostrador.deviceToken");
    const t = localStorage.getItem("mostrador.pinToken");
    if (d) headers["x-device-token"] = d;
    if (t) headers.authorization = `Bearer ${t}`;
    const r = await fetch(p, { headers });
    return r.json();
  }, path) as Promise<T>;
}

/** Abre el turno de caja si está cerrado (fondo tipeado directo). */
export async function ensureShiftOpen(page: Page, floatPesos = "20000") {
  const open = page.getByRole("region", { name: "Abrir turno" });
  const search = page.getByLabel("Escaneá o buscá por nombre");
  const shiftView = page.getByRole("region", { name: "Efectivo esperado" });
  await expect(open.or(search).or(shiftView).first()).toBeVisible({ timeout: 20_000 });
  if (await open.isVisible().catch(() => false)) {
    const other = open.getByRole("button", { name: "Hay otra cantidad" });
    await expect(other.or(open.getByLabel("Fondo inicial")).first()).toBeVisible();
    if (await other.isVisible().catch(() => false)) await other.click();
    await open.getByLabel("Fondo inicial").fill(floatPesos);
    const comment = open.getByLabel("Comentario");
    if (await comment.isVisible().catch(() => false)) await comment.fill("Prueba");
    await open.getByRole("button", { name: /^Abrir turno/ }).click();
  }
}
