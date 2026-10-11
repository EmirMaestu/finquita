import { describe, expect, it } from "vitest";
import {
  addMisc,
  addProduct,
  bumpQty,
  cartTotals,
  discountFor,
  emptyCart,
  lineAmount,
  lineRounding,
  overDiscountCap,
  removeLine,
  roundToStep,
  saleNumberLabel,
  setQty,
} from "./cart";

const coca = {
  id: "coca",
  name: "Coca-Cola 2,25 L",
  priceCents: 460000,
  saleUnit: "unit" as const,
  categoryId: null,
};
const yerba = {
  id: "yerba",
  name: "Yerba Playadito 1 kg",
  priceCents: 690000,
  saleUnit: "unit" as const,
  categoryId: null,
};
const pan = {
  id: "pan",
  name: "Pan francés",
  priceCents: 380000,
  saleUnit: "kg" as const,
  categoryId: null,
};
const jamon = {
  id: "jamon",
  name: "Jamón cocido",
  priceCents: 2100000,
  saleUnit: "kg" as const,
  categoryId: null,
};

describe("carrito", () => {
  it("escanear dos veces suma cantidad; los pesables van en su propia línea", () => {
    let c = addProduct(emptyCart(), coca).cart;
    c = addProduct(c, coca).cart;
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0]?.qty).toBe(2);
    c = addProduct(c, pan, 0.25).cart;
    c = addProduct(c, pan, 0.5).cart;
    expect(c.lines).toHaveLength(3);
  });

  it("el flujo 1 suma $ 18.550 en 4 ítems", () => {
    let c = addProduct(emptyCart(), coca).cart;
    c = addProduct(c, yerba).cart;
    c = addProduct(c, pan, 0.75).cart;
    c = addProduct(c, jamon, 0.2).cart;
    expect(cartTotals(c)).toEqual({
      itemCount: 4,
      subtotalCents: 1855000,
      discountCents: 0,
      totalCents: 1855000,
    });
  });

  it("+ y − cambian la cantidad; en cero se quita", () => {
    let { cart, lineId } = addProduct(emptyCart(), coca, 3);
    cart = bumpQty(cart, lineId, -1);
    expect(cart.lines[0]?.qty).toBe(2);
    cart = setQty(cart, lineId, 0);
    expect(cart.lines).toHaveLength(0);
    const p = addProduct(emptyCart(), pan, 0.25);
    expect(bumpQty(p.cart, p.lineId, 1).lines[0]?.qty).toBe(0.35);
    expect(removeLine(p.cart, p.lineId).lines).toEqual([]);
  });

  it("producto varios y descuentos con tope", () => {
    const c = addMisc(emptyCart(), { amountCents: 150000 });
    expect(c.lines[0]).toMatchObject({
      kind: "misc",
      description: "Varios",
      unitPriceCents: 150000,
    });
    expect(discountFor(1855000, { percentBp: 1000 })).toBe(185500);
    expect(overDiscountCap(1855000, 278250, 1000)).toBe(true);
    expect(overDiscountCap(1855000, 185500, 1000)).toBe(false);
    expect(saleNumberLabel(4187)).toBe("Venta 004187");
  });
});

describe("redondeo de pesables", () => {
  it("$ 3.375 con múltiplo de $ 50 da $ 3.400", () => {
    expect(roundToStep(337500, 5000)).toBe(340000);
    expect(roundToStep(337400, 5000)).toBe(335000);
    expect(roundToStep(337500, 1000)).toBe(338000);
    expect(roundToStep(337500, 10000)).toBe(340000);
    expect(roundToStep(337500, 0)).toBe(337500);
  });

  it("redondea el subtotal de la línea pesable y se recalcula al cambiar el peso", () => {
    // Queso a $ 13.500 el kilo: 250 g son $ 3.375 → $ 3.400.
    const queso = { ...jamon, id: "queso", name: "Queso", priceCents: 1350000 };
    const r = addProduct(emptyCart(), queso, 0.25, { weighedRoundingCents: 5000 });
    const line = r.cart.lines[0];
    expect(line && lineAmount(line)).toBe(340000);
    expect(line && lineRounding(line)).toBe(2500);
    expect(cartTotals(r.cart).totalCents).toBe(340000);
    // 300 g: $ 4.050 → $ 4.050 (ya es múltiplo).
    const more = setQty(r.cart, r.lineId, 0.3);
    expect(cartTotals(more).totalCents).toBe(405000);
  });

  it("apagado, o en productos por unidad, no redondea", () => {
    const off = addProduct(emptyCart(), { ...jamon, priceCents: 1350000 }, 0.25);
    expect(cartTotals(off.cart).totalCents).toBe(337500);
    const unit = addProduct(emptyCart(), { ...coca, priceCents: 337500 }, 1, {
      weighedRoundingCents: 5000,
    });
    expect(cartTotals(unit.cart).totalCents).toBe(337500);
  });

  it("precio al cobrar: la línea lleva el importe tipeado", () => {
    const r = addProduct(emptyCart(), coca, 1, { priceCents: 250000 });
    expect(r.cart.lines[0]?.unitPriceCents).toBe(250000);
    // Otro con otro precio va en otra línea.
    const r2 = addProduct(r.cart, coca, 1, { priceCents: 300000 });
    expect(r2.cart.lines).toHaveLength(2);
  });
});
