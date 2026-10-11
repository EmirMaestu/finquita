import {
  type CatalogItem,
  catalogOrderLink,
  catalogTotal,
  formatMoney,
  formatQty,
  roundQty,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Search, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cx } from "../../ui/cx";

type Product = {
  id: string;
  name: string;
  priceCents: number;
  unit: "unit" | "kg";
  categoryId: string | null;
  available: boolean;
};
type Catalog = {
  business: { name: string; address: string | null; city: string | null };
  welcome: string | null;
  whatsapp: string | null;
  categories: { id: string; name: string }[];
  products: Product[];
};

/** Lo que suma un toque: una unidad o un cuarto kilo. */
const step = (p: Product) => (p.unit === "kg" ? 0.25 : 1);

/**
 * Catálogo online (spec-cambios C2): página pública sin sesión, con "Hay" o "No hay",
 * carrito y "Pedir por WhatsApp" con el pedido escrito. No hay pago online.
 */
export function CatalogPage({ slug }: { slug: string }) {
  const q = useQuery({
    queryKey: ["public-catalog", slug],
    queryFn: async () => {
      const r = await fetch(`/api/public/catalog/${encodeURIComponent(slug)}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("No pudimos abrir el catálogo.");
      return (await r.json()) as Catalog;
    },
    retry: 1,
  });
  const key = `mostrador.catalog.${slug}`;
  const [cart, setCart] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, number>;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(cart));
    } catch {}
  }, [cart, key]);
  const [cat, setCat] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const data = q.data;
  useEffect(() => {
    if (data) document.title = `${data.business.name} · Catálogo`;
  }, [data]);

  const byId = useMemo(() => new Map((data?.products ?? []).map((p) => [p.id, p])), [data]);
  const items: (CatalogItem & { id: string })[] = Object.entries(cart)
    .map(([id, qty]) => ({ p: byId.get(id), qty }))
    .filter((x): x is { p: Product; qty: number } => !!x.p && x.qty > 0)
    .map(({ p, qty }) => ({ id: p.id, name: p.name, qty, unit: p.unit, priceCents: p.priceCents }));
  const bump = (p: Product, dir: 1 | -1) =>
    setCart((c) => {
      const next = roundQty(Math.max(0, (c[p.id] ?? 0) + dir * step(p)));
      const { [p.id]: _, ...rest } = c;
      return next > 0 ? { ...rest, [p.id]: next } : rest;
    });

  if (q.isPending)
    return <div className="grid min-h-full place-items-center p-6 text-texto-suave">Cargando…</div>;
  if (q.isError || data === undefined)
    return (
      <div className="grid min-h-full place-items-center p-6 text-center">
        <div>
          <p className="m-0 font-semibold">No pudimos abrir el catálogo.</p>
          <button
            type="button"
            className="mt-3 font-semibold text-primario"
            onClick={() => q.refetch()}
          >
            Probar de nuevo
          </button>
        </div>
      </div>
    );
  if (data === null)
    return (
      <div className="grid min-h-full place-items-center p-6 text-center text-texto-suave">
        Este catálogo no existe o no está publicado.
      </div>
    );

  const t = query.trim().toLowerCase();
  const list = data.products.filter(
    (p) => (!cat || p.categoryId === cat) && (!t || p.name.toLowerCase().includes(t)),
  );
  const total = catalogTotal(items);
  const link = catalogOrderLink(data.whatsapp ?? "", data.business.name, items, { name });

  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col bg-fondo pb-48">
      <header className="flex flex-col gap-1 px-4 pt-6 pb-3">
        <h1 className="m-0 text-2xl font-semibold">{data.business.name}</h1>
        {(data.business.address || data.business.city) && (
          <span className="text-sm text-texto-suave">
            {[data.business.address, data.business.city].filter(Boolean).join(", ")}
          </span>
        )}
        {data.welcome && <p className="m-0 mt-1 text-sm">{data.welcome}</p>}
      </header>
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-fondo px-4 py-2">
        <label className="flex h-11 items-center gap-2 rounded-lg border border-borde bg-superficie px-3">
          <Search size={18} aria-hidden className="text-texto-suave" />
          <input
            aria-label="Buscar en el catálogo"
            placeholder="Buscar"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[{ id: null, name: "Todo" }, ...data.categories].map((c) => (
            <button
              key={c.id ?? "all"}
              type="button"
              aria-pressed={cat === c.id}
              onClick={() => setCat(c.id)}
              className={cx(
                "h-9 shrink-0 rounded-full border px-3.5 text-sm font-semibold",
                cat === c.id ? "border-texto bg-texto text-fondo" : "border-borde bg-superficie",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <ul aria-label="Productos" className="m-0 flex list-none flex-col p-0 px-4">
        {list.map((p) => {
          const qty = cart[p.id] ?? 0;
          return (
            <li key={p.id} className="flex min-h-16 items-center gap-3 border-b border-borde py-2">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{p.name}</span>
                <span className="text-sm">
                  {formatMoney(p.priceCents)}
                  {p.unit === "kg" ? " / kg" : ""}{" "}
                  <span className={p.available ? "text-exito" : "text-texto-apagado"}>
                    · {p.available ? "Hay" : "No hay"}
                  </span>
                </span>
              </div>
              {qty > 0 && (
                <button
                  type="button"
                  aria-label={`Sacar ${p.name}`}
                  onClick={() => bump(p, -1)}
                  className="inline-flex size-10 items-center justify-center rounded-full border border-borde"
                >
                  <Minus size={18} aria-hidden />
                </button>
              )}
              {qty > 0 && (
                <span className="tnum min-w-12 text-center font-semibold">
                  {p.unit === "kg" ? formatQty(qty, "kg") : formatQty(qty)}
                </span>
              )}
              <button
                type="button"
                aria-label={`Agregar ${p.name}`}
                disabled={!p.available}
                onClick={() => bump(p, 1)}
                className="inline-flex size-10 items-center justify-center rounded-full bg-primario text-sobre-primario disabled:bg-deshabilitado disabled:text-texto-apagado"
              >
                <Plus size={18} aria-hidden />
              </button>
            </li>
          );
        })}
        {!list.length && <li className="py-8 text-center text-texto-suave">No hay productos.</li>}
      </ul>
      {items.length > 0 && (
        <section
          aria-label="Tu pedido"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-superficie px-4 py-3"
        >
          <div className="mx-auto flex max-w-2xl flex-col gap-2">
            <div className="flex items-center gap-2 text-sm">
              <ShoppingBag size={18} aria-hidden />
              <span className="flex-1">
                {items.length} {items.length === 1 ? "producto" : "productos"}
              </span>
              <output aria-label="Total del pedido" className="tnum text-lg font-semibold">
                {formatMoney(total)}
              </output>
            </div>
            <input
              aria-label="Tu nombre"
              placeholder="Tu nombre (opcional)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 rounded-lg border border-borde bg-fondo px-3"
            />
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 items-center justify-center rounded-lg bg-[#25D366] text-base font-semibold text-white no-underline"
            >
              Pedir por WhatsApp
            </a>
            <span className="text-center text-xs text-texto-suave">
              El total es aproximado: los pesables se cobran por el peso real.
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
