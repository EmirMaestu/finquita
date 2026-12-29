import { type AlertMatrix, DEFAULT_ALERTS } from "./alerts";
import { type CatalogSettings, DEFAULT_CATALOG } from "./catalog";
import { DEFAULT_SCALE, type ScaleSettings } from "./scale";
/** Ajustes con sus valores por defecto (modo simple). */

export type Features = {
  /** "PIN en el mostrador": apagado, todos entran con contraseña y lo que pedía PIN va con aviso. */
  pin: boolean;
  /** Al quitar un ítem de la venta se elige un motivo (queda en Actividad y en el reporte de caja). */
  removeReason: boolean;
  /** Listas de precios de venta (Mayorista, etc.) además de la minorista. */
  priceLists: boolean;
  /** Variantes de producto (sabor, color, talle) con stock y código propios. */
  variants: boolean;
  promotions: boolean;
  lots: boolean;
  counts: boolean;
  multiRegister: boolean;
};

export const DEFAULT_FEATURES: Features = {
  pin: false,
  removeReason: false,
  priceLists: false,
  variants: false,
  promotions: false,
  lots: false,
  counts: false,
  multiRegister: false,
};

export type PricingSettings = {
  /** Redondeo del precio en centavos: 1000 ($ 10), 5000 ($ 50) o 10000 ($ 100). */
  roundingCents: number;
  defaultMarginBp: number;
  /** Ganancia mínima: por debajo, el producto se marca. */
  minMarginBp: number;
  /** Tope de descuento sin PIN, en puntos básicos. */
  discountCapBp: number;
  sellWithoutStock: "warn" | "pin";
  reserveDays: number;
  /** Redondeo del subtotal de cada pesable: 0 (apagado), 1000, 5000 o 10000. */
  weighedRoundingCents: number;
  /** Al cambiar la lista de precios en Vender, las líneas ya cargadas toman el precio nuevo. */
  recalcOnListChange: boolean;
};

export const DEFAULT_PRICING: PricingSettings = {
  roundingCents: 5000,
  defaultMarginBp: 4000,
  minMarginBp: 2000,
  discountCapBp: 1000,
  sellWithoutStock: "warn",
  reserveDays: 2,
  weighedRoundingCents: 0,
  recalcOnListChange: true,
};

export type PaymentMethodSettings = {
  enabled: boolean;
  /** Recargo (+) o descuento (−) del medio, en puntos básicos. */
  surchargeBp: number;
  /** Comisión que cobra el medio (para rentabilidad), en puntos básicos. */
  feeBp: number;
};

export type PaymentsSettings = {
  methods: Record<
    "cash" | "debit" | "credit" | "transfer" | "qr" | "account",
    PaymentMethodSettings
  >;
  alias: string;
  cvu: string;
  /** Imagen del QR fijo del local (data URL). */
  qrImage: string | null;
};

export const DEFAULT_PAYMENTS: PaymentsSettings = {
  methods: {
    cash: { enabled: true, surchargeBp: 0, feeBp: 0 },
    debit: { enabled: true, surchargeBp: 0, feeBp: 80 },
    credit: { enabled: true, surchargeBp: 1000, feeBp: 180 },
    transfer: { enabled: true, surchargeBp: 0, feeBp: 0 },
    qr: { enabled: true, surchargeBp: 0, feeBp: 80 },
    account: { enabled: true, surchargeBp: 0, feeBp: 0 },
  },
  alias: "",
  cvu: "",
  qrImage: null,
};

export type TicketSettings = {
  /** Hay impresora térmica conectada a este local. */
  printer: boolean;
  width: 58 | 80;
  header: string;
  footer: string;
  autoPrint: boolean;
  copies: number;
  /** El ticket de una venta fiada muestra el saldo total del cliente. */
  showCustomerBalance: boolean;
};

export const DEFAULT_TICKETS: TicketSettings = {
  printer: false,
  width: 58,
  header: "",
  footer: "¡Gracias por tu compra!",
  autoPrint: false,
  copies: 1,
  showCustomerBalance: false,
};

/** Ajustes > Cajas: conteo ciego y billetes y monedas que se cuentan (en pesos). */
export type CashSettings = { blindCount: boolean; denominations: number[] };

export const DEFAULT_CASH: CashSettings = {
  blindCount: true,
  denominations: [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10],
};

/** Facturación electrónica (fase 2): por ahora, solo "Avisame cuando esté". */
export type InvoicingSettings = { notifyWhenReady: boolean };

export type SettingsMap = {
  features: Features;
  alerts: AlertMatrix;
  cash: CashSettings;
  invoicing: InvoicingSettings;
  pricing: PricingSettings;
  payments: PaymentsSettings;
  tickets: TicketSettings;
  /** Ajustes > Dispositivos: balanza por puerto serie y etiquetas con peso o importe. */
  scale: ScaleSettings;
  /** Ajustes > Catálogo: página pública con pedido por WhatsApp (apagado). */
  catalog: CatalogSettings;
};

export const DEFAULT_SETTINGS: SettingsMap = {
  features: DEFAULT_FEATURES,
  alerts: DEFAULT_ALERTS,
  cash: DEFAULT_CASH,
  invoicing: { notifyWhenReady: false },
  pricing: DEFAULT_PRICING,
  payments: DEFAULT_PAYMENTS,
  tickets: DEFAULT_TICKETS,
  scale: DEFAULT_SCALE,
  catalog: DEFAULT_CATALOG,
};

/** Recargo de un medio sobre un monto: crédito +10 % sobre $ 8.550 → $ 855. */
/** Motivos al quitar un ítem de la venta (Ajustes > Funciones). */
export const REMOVE_REASONS = {
  regret: "Se arrepintió",
  scan_error: "Error de escaneo",
  no_money: "Sin plata",
  other: "Otro",
} as const;
export type RemoveReason = keyof typeof REMOVE_REASONS;

export function surchargeFor(amountCents: number, bp: number): number {
  return Math.round((amountCents * bp) / 10000);
}

/** "20000, 10000, 2.000" → [20000, 10000, 2000]; "1.000,50" o "abc" → null. */
export function parseDenominations(text: string): number[] | null {
  // "1,5" (coma entre números, sin espacio) es un decimal: no se parte en dos billetes.
  if (/\d,\d/.test(text)) return null;
  const out: number[] = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const t = raw.trim();
    if (!t) continue;
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(t)) return null;
    const n = Number(t.replace(/\./g, ""));
    if (!n || n > 100_000 || out.includes(n)) return null;
    out.push(n);
  }
  return out.length ? out.sort((a, b) => b - a) : null;
}
