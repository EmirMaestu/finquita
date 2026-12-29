/** Catálogo online (spec-cambios C2): página pública con carrito y pedido por WhatsApp. */
import { formatMoney } from "./money";
import { waLink } from "./orders";
import { formatQty, lineTotal } from "./qty";

export type CatalogSettings = {
  enabled: boolean;
  /** La dirección: /c/<slug>. Vacío: sale del nombre del negocio. */
  slug: string;
  /** Categorías que se muestran (vacío: todas). */
  categoryIds: string[];
  /** WhatsApp del local, donde llegan los pedidos. */
  whatsapp: string;
  welcome: string;
};

export const DEFAULT_CATALOG: CatalogSettings = {
  enabled: false,
  slug: "",
  categoryIds: [],
  whatsapp: "",
  welcome: "",
};

/** "Almacén La Esquina" → "almacen-la-esquina". */
export function catalogSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export type CatalogItem = {
  name: string;
  qty: number;
  unit: "unit" | "kg";
  /** Precio minorista (por unidad o por kilo). */
  priceCents: number;
};

export function catalogTotal(items: CatalogItem[]): number {
  return items.reduce((s, i) => s + lineTotal(i.priceCents, i.qty), 0);
}

/** El pedido escrito para WhatsApp: un renglón por producto y el total aproximado. */
export function catalogOrderText(
  businessName: string,
  items: CatalogItem[],
  customer?: { name?: string; note?: string },
): string {
  const lines = [`¡Hola ${businessName}! Quiero hacer este pedido:`, ""];
  for (const i of items) {
    const qty = i.unit === "kg" ? formatQty(i.qty, "kg") : `${formatQty(i.qty)} x`;
    lines.push(`• ${qty} ${i.name} (${formatMoney(lineTotal(i.priceCents, i.qty))})`);
  }
  lines.push("", `Total aproximado: ${formatMoney(catalogTotal(items))}`);
  if (customer?.name?.trim()) lines.push(`A nombre de: ${customer.name.trim()}`);
  if (customer?.note?.trim()) lines.push(`Nota: ${customer.note.trim()}`);
  return lines.join("\n");
}

/** El enlace wa.me con el pedido escrito, al número del local. */
export function catalogOrderLink(
  whatsapp: string,
  businessName: string,
  items: CatalogItem[],
  customer?: { name?: string; note?: string },
): string {
  return waLink(whatsapp, catalogOrderText(businessName, items, customer));
}
