/**
 * Plantillas CSV de cada importación (spec-cambios C2) y lectura de las importaciones
 * simples (clientes, proveedores y categorías), con columnas fijas por encabezado.
 */
import { IMPORT_FIELDS } from "./importing";
import { parseMoney } from "./money";
import { writeCsv } from "./xlsx-writer";

export type ImportKind = "products" | "customers" | "suppliers" | "categories";

type Template = { file: string; headers: string[]; example: string[][] };

export const IMPORT_TEMPLATES: Record<ImportKind, Template> = {
  products: {
    file: "plantilla-productos.csv",
    headers: Object.values(IMPORT_FIELDS),
    example: [
      [
        "Galletitas de agua 3 x 100 g",
        "7790000777001",
        "",
        "1900",
        "1250",
        "Almacén",
        "12",
        "4",
        "",
        "u",
      ],
      [
        "Salame tipo milán",
        "",
        "1050",
        "16500",
        "11200",
        "Fiambres y quesos",
        "2,5",
        "1",
        "",
        "kg",
      ],
    ],
  },
  customers: {
    file: "plantilla-clientes.csv",
    headers: ["Nombre", "Apodo", "Teléfono", "Dirección", "DNI", "Límite", "Plazo"],
    example: [
      ["Juana Pérez", "Juani", "2614556677", "Belgrano 450", "", "30000", "30 días"],
      ["Comedor Los Pinos", "", "2615001122", "", "", "15000", "Semanal"],
    ],
  },
  suppliers: {
    file: "plantilla-proveedores.csv",
    headers: [
      "Nombre",
      "Razón social",
      "CUIT",
      "WhatsApp",
      "Email",
      "Contacto",
      "Plazo de pago (días)",
    ],
    example: [
      [
        "Mayorista Ejemplo",
        "Mayorista Ejemplo SRL",
        "30-71234567-8",
        "2614001122",
        "",
        "Marcelo",
        "15",
      ],
      ["Granja Ejemplo", "", "", "2614330099", "pedidos@granja.example", "", "7"],
    ],
  },
  categories: {
    file: "plantilla-categorias.csv",
    headers: ["Categoría", "Subcategoría", "Ganancia (%)"],
    example: [
      ["Bebidas", "Gaseosas", "35"],
      ["Almacén", "", "40"],
    ],
  },
};

export const IMPORT_LABEL: Record<ImportKind, string> = {
  products: "Productos",
  customers: "Clientes",
  suppliers: "Proveedores",
  categories: "Categorías",
};

/** La plantilla con su encabezado y dos filas de ejemplo, lista para abrir con Excel. */
export function templateCsv(kind: ImportKind): string {
  const t = IMPORT_TEMPLATES[kind];
  return writeCsv([t.headers, ...t.example]);
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Índice de cada columna de la plantilla en el archivo (por el texto del encabezado). */
function columns(kind: ImportKind, header: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const h = header.map(norm);
  for (const name of IMPORT_TEMPLATES[kind].headers) {
    const i = h.indexOf(norm(name));
    if (i >= 0) out[name] = i;
  }
  return out;
}

export type SimpleImportRow<T> = { line: number; data: T | null; error: string | null };

function readRows<T>(
  kind: ImportKind,
  rows: string[][],
  required: string,
  build: (get: (col: string) => string) => T | string,
): SimpleImportRow<T>[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const cols = columns(kind, header);
  if (cols[required] === undefined)
    return [{ line: 1, data: null, error: `Falta la columna "${required}": usá la plantilla.` }];
  return body
    .map((cells, i) => ({ cells, line: i + 2 }))
    .filter(({ cells }) => cells.some((c) => c.trim()))
    .map(({ cells, line }) => {
      const get = (col: string) => {
        const i = cols[col];
        return i === undefined ? "" : (cells[i] ?? "").trim();
      };
      const r = build(get);
      return typeof r === "string"
        ? { line, data: null, error: r }
        : { line, data: r, error: null };
    });
}

export type CustomerImport = {
  name: string;
  nickname: string | null;
  phone: string | null;
  address: string | null;
  dni: string | null;
  creditLimitCents: number;
  terms: "weekly" | "biweekly" | "30d" | "month_end";
};

const TERMS: Record<string, CustomerImport["terms"]> = {
  semanal: "weekly",
  quincenal: "biweekly",
  "30 dias": "30d",
  "fin de mes": "month_end",
};

export function readCustomers(rows: string[][]): SimpleImportRow<CustomerImport>[] {
  return readRows("customers", rows, "Nombre", (get) => {
    const name = get("Nombre");
    if (!name) return "Falta el nombre";
    const limit = get("Límite");
    const cents = limit ? parseMoney(limit) : 0;
    if (cents === null || cents < 0) return `El límite "${limit}" no es un monto`;
    const plazo = norm(get("Plazo"));
    const terms = plazo ? TERMS[plazo] : "30d";
    if (!terms) return `El plazo "${get("Plazo")}" no es semanal, quincenal, 30 días ni fin de mes`;
    return {
      name,
      nickname: get("Apodo") || null,
      phone: get("Teléfono") || null,
      address: get("Dirección") || null,
      dni: get("DNI") || null,
      creditLimitCents: cents,
      terms,
    };
  });
}

export type SupplierImport = {
  name: string;
  legalName: string | null;
  cuit: string | null;
  whatsapp: string | null;
  email: string | null;
  contactName: string | null;
  paymentTermsDays: number | null;
};

export function readSuppliers(rows: string[][]): SimpleImportRow<SupplierImport>[] {
  return readRows("suppliers", rows, "Nombre", (get) => {
    const name = get("Nombre");
    if (!name) return "Falta el nombre";
    const days = get("Plazo de pago (días)");
    const n = days ? Number(days) : null;
    if (n !== null && (!Number.isInteger(n) || n < 0))
      return `El plazo "${days}" no es un número de días`;
    return {
      name,
      legalName: get("Razón social") || null,
      cuit: get("CUIT") || null,
      whatsapp: get("WhatsApp").replace(/[^\d+]/g, "") || null,
      email: get("Email") || null,
      contactName: get("Contacto") || null,
      paymentTermsDays: n,
    };
  });
}

export type CategoryImport = { name: string; child: string | null; marginBp: number | null };

export function readCategories(rows: string[][]): SimpleImportRow<CategoryImport>[] {
  return readRows("categories", rows, "Categoría", (get) => {
    const name = get("Categoría");
    if (!name) return "Falta la categoría";
    const pct = get("Ganancia (%)").replace("%", "").replace(",", ".");
    const n = pct ? Number(pct) : null;
    if (n !== null && (Number.isNaN(n) || n < 0))
      return `La ganancia "${get("Ganancia (%)")}" no es un porcentaje`;
    return {
      name,
      child: get("Subcategoría") || null,
      marginBp: n === null ? null : Math.round(n * 100),
    };
  });
}
