/** El registro de actividad, en palabras: la API guarda códigos ("product.price_changed"). */
const ACTION: Record<string, string> = {
  "admin.reset_password": "Soporte cambió una contraseña",
  "admin.reset_pin": "Soporte cambió un PIN",
  "business.created": "Creó el negocio",
  "business.updated": "Cambió los datos del negocio",
  "category.created": "Creó una categoría",
  "category.deleted": "Borró una categoría",
  "category.updated": "Cambió una categoría",
  "credit.reversed": "Anuló un movimiento de fiado",
  "customer.limit_changed": "Cambió el límite de un cliente",
  "device.enabled": "Habilitó un dispositivo",
  "device.revoked": "Revocó un dispositivo",
  "lot.supplier": "Devolvió un lote al proveedor",
  "lot.waste": "Dio de baja un lote vencido",
  "member.invited": "Invitó a alguien al equipo",
  "member.patio_linked": "Unió su cuenta Patio",
  "member.patio_unlinked": "Desunió una cuenta Patio",
  "member.permissions": "Cambió permisos",
  "member.pin_changed": "Cambió un PIN",
  "order.created": "Armó un pedido",
  "order.status": "Cambió el estado de un pedido",
  "payable.created": "Cargó una factura de proveedor",
  "payable.paid": "Registró un pago a proveedor",
  "price_list.applied": "Aplicó una lista de precios",
  "product.barcode_added": "Agregó un código de barras",
  "product.barcode_removed": "Quitó un código de barras",
  "product.bulk_price_change": "Cambió precios en grupo",
  "product.created": "Creó un producto",
  "product.deleted": "Borró un producto",
  "product.imported": "Importó productos",
  "product.plu_assigned": "Asignó el código de balanza",
  "product.price_changed": "Cambió un precio",
  "product.updated": "Cambió un producto",
  "promotion.created": "Creó una promoción",
  "promotion.updated": "Cambió una promoción",
  "receipt.costs": "Completó los costos de una recepción",
  "register.created": "Agregó una caja",
  "register.updated": "Cambió una caja",
  "settings.alerts": "Cambió los avisos",
  "settings.cash": "Cambió los ajustes de caja",
  "settings.features": "Prendió o apagó una función",
  "settings.invoicing": "Cambió los ajustes de facturación",
  "settings.payments": "Cambió los medios de pago",
  "settings.pricing": "Cambió los ajustes de precios",
  "settings.tickets": "Cambió los ajustes de tickets",
  "stock.adjustment_approved": "Aprobó un ajuste de stock",
  "stock.adjustment_rejected": "Rechazó un ajuste de stock",
  "stock.count_approved": "Aprobó un conteo",
  "supplier.created": "Creó un proveedor",
  "supplier.deleted": "Borró un proveedor",
  "supplier.updated": "Cambió un proveedor",
};

/** Lo que se puede filtrar: solo lo que la API anota. */
export const ENTITIES: readonly [string, string][] = [
  ["product", "Productos y precios"],
  ["category", "Categorías"],
  ["promotion", "Promociones"],
  ["lot", "Lotes"],
  ["stock_movement", "Ajustes de stock"],
  ["stock_count", "Conteos"],
  ["supplier", "Proveedores"],
  ["purchase_order", "Pedidos"],
  ["receipt", "Recepciones"],
  ["supplier_invoice", "Facturas y pagos"],
  ["customer", "Clientes"],
  ["customer_ledger", "Fiado"],
  ["member", "Usuarios"],
  ["device", "Dispositivos"],
  ["register", "Cajas"],
  ["settings", "Ajustes"],
  ["business", "Negocio"],
];

const ENTITY = Object.fromEntries(ENTITIES);

export function actionLabel(action: string, entityType: string): string {
  // Una acción nueva que todavía no tiene su frase no muestra el código en inglés.
  return ACTION[action] ?? `Cambio en ${(ENTITY[entityType] ?? "otros datos").toLowerCase()}`;
}

/** De qué se trata ("Coca-Cola 2,25 L"), si el registro lo guardó. */
export function subjectOf(before: unknown, after: unknown): string | null {
  for (const x of [after, before]) {
    if (!x || typeof x !== "object") continue;
    const name = (x as Record<string, unknown>).name;
    if (typeof name === "string" && name) return name;
  }
  return null;
}
