import { expect, test } from "@playwright/test";
import { ensureShiftOpen, loginAs, scanWithGun } from "./helpers";

test("consulta un precio con F7 sin tocar la venta y cobra con doble Enter", async ({ page }) => {
  await loginAs(page, "tomas");
  await page.goto("/vender");
  await ensureShiftOpen(page);
  const search = page.getByLabel("Escaneá o buscá por nombre");
  await expect(search).toBeVisible();
  await expect(page.getByRole("button", { name: /Pan francés/ })).toBeVisible({ timeout: 20_000 });

  // F7: consultar precio con la pistola. La venta no cambia.
  await page.keyboard.press("F7");
  const check = page.getByRole("dialog", { name: "Consultar precio" });
  await expect(check).toBeVisible();
  await scanWithGun(page, "7791234000012");
  await expect(check.getByRole("region", { name: "Precio consultado" })).toContainText("$ 6.900");
  await page.keyboard.press("Escape");
  await expect(check).toBeHidden();
  await expect(page.getByRole("status", { name: "Total" })).toHaveText("$ 0");

  // Ahora sí la vende y cobra con Enter dos veces (buscador vacío).
  await scanWithGun(page, "7791234000012");
  await expect(page.getByRole("status", { name: "Total" })).toHaveText("$ 6.900");
  await search.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await expect(pay).toBeVisible();
  await pay.getByRole("button", { name: "Justo" }).click();
  await pay.getByRole("button", { name: /Confirmar cobro/ }).click();
  await expect(page.getByRole("button", { name: "Venta lista" })).toContainText("$ 6.900");
});
