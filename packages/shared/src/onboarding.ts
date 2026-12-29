/** Alta del negocio: rubros con sus categorías sugeridas y provincias (spec-cambios C2). */

export type BusinessKind = {
  id: string;
  label: string;
  /** Categorías que se crean al elegir el rubro (se pueden borrar o cambiar). */
  categories: string[];
};

export const BUSINESS_KINDS: BusinessKind[] = [
  {
    id: "almacen",
    label: "Almacén",
    categories: [
      "Almacén",
      "Bebidas",
      "Lácteos",
      "Fiambres y quesos",
      "Panadería",
      "Limpieza",
      "Perfumería",
      "Kiosco",
      "Verdulería",
      "Congelados",
    ],
  },
  {
    id: "kiosco",
    label: "Kiosco",
    categories: [
      "Golosinas",
      "Bebidas",
      "Cigarrillos",
      "Galletitas",
      "Snacks",
      "Helados",
      "Varios",
    ],
  },
  {
    id: "autoservicio",
    label: "Autoservicio o minimercado",
    categories: [
      "Almacén",
      "Bebidas",
      "Lácteos",
      "Fiambres y quesos",
      "Carnicería",
      "Verdulería",
      "Panadería",
      "Limpieza",
      "Perfumería",
      "Congelados",
      "Mascotas",
    ],
  },
  {
    id: "verduleria",
    label: "Verdulería",
    categories: ["Verduras", "Frutas", "Hierbas", "Huevos", "Almacén"],
  },
  {
    id: "dietetica",
    label: "Dietética",
    categories: [
      "Frutos secos",
      "Cereales y semillas",
      "Harinas",
      "Especias",
      "Sin TACC",
      "Suplementos",
    ],
  },
  {
    id: "otro",
    label: "Otro rubro",
    categories: [],
  },
];

export const PROVINCES = [
  "Buenos Aires",
  "Ciudad Autónoma de Buenos Aires",
  "Catamarca",
  "Chaco",
  "Chubut",
  "Córdoba",
  "Corrientes",
  "Entre Ríos",
  "Formosa",
  "Jujuy",
  "La Pampa",
  "La Rioja",
  "Mendoza",
  "Misiones",
  "Neuquén",
  "Río Negro",
  "Salta",
  "San Juan",
  "San Luis",
  "Santa Cruz",
  "Santa Fe",
  "Santiago del Estero",
  "Tierra del Fuego",
  "Tucumán",
] as const;

/** Cómo arrancó el dueño: tutorial en su negocio, videos u omitir (la bienvenida). */
export type Onboarding = {
  dismissed?: boolean;
  welcome?: "tutorial" | "videos" | "skipped";
};

export function businessKind(id: string | null | undefined): BusinessKind | undefined {
  return BUSINESS_KINDS.find((k) => k.id === id);
}
