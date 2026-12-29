/** Listas de precios de venta: Minorista (el precio del producto) y las que arme el dueño. */
import type { Cart, SellableProduct } from "./cart";
import { roundPrice } from "./pricing";

export type SalePriceList = {
  id: string;
  name: string;
  /** % sobre la minorista para lo que no tiene precio propio (−1000 = 10 % menos). */
  percentBp: number;
  active?: boolean;
  /** Precios propios por producto, en la unidad del producto (como priceCents). */
  items: { productId: string; priceCents: number }[];
};

export const RETAIL_LIST_NAME = "Minorista";

/**
 * Precio de un producto en una lista, en su unidad: el propio de la lista o la minorista con
 * el %, redondeado como los precios del local. Sin lista, la minorista.
 */
export function listPrice(
  p: { id: string; priceCents: number },
  list: SalePriceList | null | undefined,
  roundingCents: number,
): number {
  if (!list) return p.priceCents;
  const own = list.items.find((i) => i.productId === p.id);
  if (own) return own.priceCents;
  if (!list.percentBp) return p.priceCents;
  return roundPrice((p.priceCents * (10000 + list.percentBp)) / 10000, roundingCents);
}

/** Precio de la línea en el carrito: los de 100 g se venden por kilo. */
export function cartUnitPrice(p: SellableProduct, priceCents: number): number {
  return p.saleUnit === "100g" ? priceCents * 10 : priceCents;
}

/**
 * La venta pasa a una lista (al asignar el cliente o a mano). Con `recalc`, las líneas ya
 * cargadas toman el precio de la lista (menos las de precio tipeado); sin `recalc`, solo lo
 * que se agregue después.
 */
export function applyPriceList(
  cart: Cart,
  list: SalePriceList | null,
  product: (id: string) => SellableProduct | undefined,
  roundingCents: number,
  recalc: boolean,
): Cart {
  const next: Cart = { ...cart, priceListId: list?.id ?? null };
  if (!recalc) return next;
  return {
    ...next,
    lines: next.lines.map((l) => {
      if (l.kind !== "product" || !l.productId || l.manualPrice) return l;
      const p = product(l.productId);
      if (!p) return l;
      return {
        ...l,
        unitPriceCents: cartUnitPrice(p, listPrice(p, list, roundingCents)),
        priceListName: list ? list.name : null,
      };
    }),
  };
}
