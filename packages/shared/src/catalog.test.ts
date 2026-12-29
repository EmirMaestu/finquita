import { describe, expect, it } from "vitest";
import { catalogOrderLink, catalogOrderText, catalogSlug, catalogTotal } from "./catalog";

const items = [
  { name: "Coca-Cola 2,25 L", qty: 2, unit: "unit" as const, priceCents: 460000 },
  { name: "Queso cremoso", qty: 0.5, unit: "kg" as const, priceCents: 1350000 },
];

describe("catálogo online", () => {
  it("arma la dirección con el nombre del negocio", () => {
    expect(catalogSlug("Almacén La Esquina")).toBe("almacen-la-esquina");
    expect(catalogSlug("  Don Pepe & Hijos!! ")).toBe("don-pepe-hijos");
  });

  it("escribe el pedido con cada producto y el total", () => {
    expect(catalogTotal(items)).toBe(1595000);
    expect(catalogOrderText("Almacén La Esquina", items, { name: "Marta" })).toBe(
      [
        "¡Hola Almacén La Esquina! Quiero hacer este pedido:",
        "",
        "• 2 x Coca-Cola 2,25 L ($ 9.200)",
        "• 0,500 kg Queso cremoso ($ 6.750)",
        "",
        "Total aproximado: $ 15.950",
        "A nombre de: Marta",
      ].join("\n"),
    );
  });

  it("el enlace wa.me lleva el número del local y el pedido", () => {
    const link = catalogOrderLink("0261 456-7890", "La Esquina", items);
    expect(link.startsWith("https://wa.me/5492614567890?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1] ?? "")).toContain("2 x Coca-Cola 2,25 L");
  });
});
