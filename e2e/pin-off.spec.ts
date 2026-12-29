import { expect, test } from "@playwright/test";
import { apiFromPage, ensureShiftOpen, loginAs, loginOwner, scanWithGun } from "./helpers";

test("PIN apagado: Tomás entra con contraseña, anula una venta sin PIN y el dueño ve el aviso", async ({
  browser,
}) => {
  // En la Mac del mostrador, Tomás entra con usuario y contraseña (sin teclado de PIN).
  const mac = await browser.newPage();
  await loginAs(mac, "tomas");
  await mac.goto("/vender");
  await ensureShiftOpen(mac);
  await expect(mac.getByRole("button", { name: /Pan francés/ })).toBeVisible({ timeout: 20_000 });

  type Reg = { lastSaleNumber: number };
  const lastNumber = async () =>
    (await apiFromPage<Reg[]>(mac, "/api/registers"))[0]?.lastSaleNumber ?? 0;
  const before = await lastNumber();

  // Vende una Coca-Cola.
  await scanWithGun(mac, "7791234000012");
  await expect(mac.getByRole("status", { name: "Total" })).toHaveText("$ 6.900");
  await mac.keyboard.press("F12");
  const pay = mac.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("button", { name: "Justo" }).click();
  await pay.getByRole("button", { name: /Confirmar cobro/ }).click();
  await expect(mac.getByRole("button", { name: "Venta lista" })).toBeVisible();

  // Espera a que la venta llegue al servidor.
  let number = 0;
  await expect(async () => {
    number = await lastNumber();
    expect(number).toBeGreaterThan(before);
  }).toPass();
  const label = String(number).padStart(6, "0");

  // La anula desde el historial: el botón no pide PIN.
  await mac.goto("/vender/historial");
  await mac.getByLabel("Número de venta").fill(String(number));
  await mac.getByRole("table", { name: "Ventas" }).getByText(label).click();
  const detail = mac.getByRole("complementary", { name: "Detalle de la venta" });
  await detail.getByRole("button", { name: "Anular", exact: true }).click();
  const dialog = mac.getByRole("dialog", { name: /^Anular la venta/ });
  await dialog.getByLabel("Motivo").fill("Se equivocó de producto");
  await dialog.getByRole("button", { name: "Anular", exact: true }).click();
  await expect(mac.getByText("Autorizá con tu PIN")).toHaveCount(0);
  await expect(mac.getByText(/anulada$/).first()).toBeVisible();

  // El dueño ve el aviso en la campana.
  const owner = await browser.newPage();
  await loginOwner(owner);
  await expect(async () => {
    await owner.goto("/avisos");
    await expect(owner.getByRole("list", { name: "Lista de avisos" })).toContainText(
      `Venta ${label} anulada · $ 6.900`,
      { timeout: 2000 },
    );
  }).toPass({ timeout: 20_000 });
});
