import { expect, test } from "@playwright/test";
import { putSetting } from "./helpers";

test.afterAll(() => putSetting("catalog", { enabled: false }));

test("catálogo online: sin sesión, arma un carrito y el enlace wa.me trae el pedido escrito", async ({
  browser,
}) => {
  await putSetting("catalog", { enabled: true, whatsapp: "0261 4567890", welcome: "Pedí y pasá" });

  // Un cliente cualquiera: navegador nuevo, sin cuenta ni dispositivo habilitado.
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/c/almacen-la-esquina");
  await expect(page.getByRole("heading", { name: "Almacén La Esquina" })).toBeVisible();
  await expect(page.getByText("Pedí y pasá")).toBeVisible();
  await expect(page.getByLabel("Usuario o email")).toHaveCount(0);

  await page.getByLabel("Buscar en el catálogo").fill("coca");
  const coca = page.getByRole("list", { name: "Productos" }).getByRole("listitem").first();
  await expect(coca).toContainText("Coca-Cola 2,25 L");
  await expect(coca).toContainText("Hay");
  await page.getByRole("button", { name: "Agregar Coca-Cola 2,25 L" }).click();
  await page.getByRole("button", { name: "Agregar Coca-Cola 2,25 L" }).click();

  const order = page.getByRole("region", { name: "Tu pedido" });
  await expect(order.getByRole("status", { name: "Total del pedido" })).toHaveText("$ 9.200");
  await order.getByLabel("Tu nombre").fill("Marta");
  const href = await order.getByRole("link", { name: "Pedir por WhatsApp" }).getAttribute("href");
  expect(href?.startsWith("https://wa.me/5492614567890?text=")).toBe(true);
  const text = decodeURIComponent(href?.split("text=")[1] ?? "");
  expect(text).toContain("¡Hola Almacén La Esquina! Quiero hacer este pedido:");
  expect(text).toContain("• 2 x Coca-Cola 2,25 L ($ 9.200)");
  expect(text).toContain("Total aproximado: $ 9.200");
  expect(text).toContain("A nombre de: Marta");
  await ctx.close();
});
