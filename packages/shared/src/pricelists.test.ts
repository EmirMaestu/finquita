import { describe, expect, it } from "vitest";
import { addProduct, cartTotals, emptyCart } from "./cart";
import { applyPriceList, listPrice, type SalePriceList } from "./pricelists";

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
const mayorista: SalePriceList = {
  id: "may",
  name: "Mayorista",
  percentBp: -1000,
  items: [{ productId: "coca", priceCents: 400000 }],
};
const products = new Map([coca, yerba].map((p) => [p.id, p]));

/** Lo que haría Vender: el precio del producto en la lista del cliente. */
function sellTo(list: SalePriceList | null) {
  const p = coca;
  const price = listPrice(p, list, 5000);
  const r = addProduct(emptyCart(), p, 2, {
    list: list ? { name: list.name, priceCents: price } : null,
  });
  return r.cart;
}

describe("listas de precios de venta", () => {
  it("el mismo producto a dos clientes con listas distintas da precios distintos", () => {
    const rosa = sellTo(null);
    const almacenVecino = sellTo(mayorista);
    expect(cartTotals(rosa).totalCents).toBe(920000);
    expect(cartTotals(almacenVecino).totalCents).toBe(800000);
    expect(almacenVecino.lines[0]?.priceListName).toBe("Mayorista");
    expect(rosa.lines[0]?.priceListName).toBeUndefined();
  });

  it("sin precio propio, la minorista con el % y el redondeo del local", () => {
    // $ 6.900 − 10 % = $ 6.210 → $ 6.250 (redondeo a $ 50 para arriba).
    expect(listPrice(yerba, mayorista, 5000)).toBe(625000);
    expect(listPrice(yerba, null, 5000)).toBe(690000);
    expect(listPrice(yerba, { ...mayorista, percentBp: 0, items: [] }, 5000)).toBe(690000);
  });

  it("al cambiar de lista, recalcula las líneas cargadas solo si se pide", () => {
    const cart = addProduct(addProduct(emptyCart(), coca).cart, yerba).cart;
    const typed = addProduct(cart, coca, 1, { priceCents: 100000 }).cart;
    const lookup = (id: string) => products.get(id);
    const same = applyPriceList(typed, mayorista, lookup, 5000, false);
    expect(same.priceListId).toBe("may");
    expect(cartTotals(same).totalCents).toBe(460000 + 690000 + 100000);
    const recalc = applyPriceList(typed, mayorista, lookup, 5000, true);
    // Coca $ 4.000 (propio), yerba $ 6.250 (−10 %), la tipeada no cambia.
    expect(cartTotals(recalc).totalCents).toBe(400000 + 625000 + 100000);
    const back = applyPriceList(recalc, null, lookup, 5000, true);
    expect(cartTotals(back).totalCents).toBe(460000 + 690000 + 100000);
    expect(back.lines[0]?.priceListName).toBeNull();
  });
});
