import {
  type CatalogItem,
  catalogOrderLink,
  catalogTotal,
  formatMoney,
  formatQty,
  plural,
  roundQty,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { MapPin, MessageCircle, Minus, Plus, Store, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, IconButton, LinkButton } from "../../ui/Button";
import { Chip, FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { List } from "../../ui/List";
import { SearchField } from "../../ui/SearchField";
import { EmptyState, Skeleton, SkeletonList } from "../../ui/States";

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
    return (
      <div className="mx-auto max-w-5xl px-4 pt-8 sm:px-6">
        <Skeleton className="mb-6 h-9 w-56" />
        <SkeletonList rows={8} />
      </div>
    );
  if (q.isError || data === undefined)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <EmptyState
          icon={<TriangleAlert />}
          title="No pudimos abrir el catálogo"
          body="Fijate la conexión y probá de nuevo."
          action={<Button onClick={() => q.refetch()}>Reintentar</Button>}
        />
      </div>
    );
  if (data === null)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <EmptyState
          icon={<Store />}
          title="Este catálogo no está publicado"
          body="Pedile el enlace al negocio: puede haber cambiado."
        />
      </div>
    );

  const t = query.trim().toLowerCase();
  const list = data.products.filter(
    (p) => (!cat || p.categoryId === cat) && (!t || p.name.toLowerCase().includes(t)),
  );
  const total = catalogTotal(items);
  const place = [data.business.address, data.business.city].filter(Boolean).join(", ");
  const link = catalogOrderLink(data.whatsapp ?? "", data.business.name, items, { name });

  return (
    <div
      className={cx(
        "mx-auto grid min-h-dvh max-w-5xl content-start gap-x-10 bg-fondo px-4 sm:px-6",
        items.length > 0 ? "pb-72 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-16" : "pb-16",
      )}
    >
      <header className="flex flex-col gap-1.5 pt-8 pb-4 lg:col-span-full lg:pt-12">
        <h1 className="pui-title pui-title--screen">{data.business.name}</h1>
        {place && (
          <span className="flex items-center gap-1.5 text-texto-suave">
            <MapPin size={18} aria-hidden />
            {place}
          </span>
        )}
        {data.welcome && <p className="pui-text">{data.welcome}</p>}
      </header>
      <div className="min-w-0">
        <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 bg-fondo px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <SearchField
            label="Buscar en el catálogo"
            placeholder="Buscá un producto"
            value={query}
            onChange={setQuery}
          />
          {data.categories.length > 1 && (
            <div className="pui-chips -mx-4 flex-nowrap overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 *:shrink-0">
              {[{ id: null, name: "Todo" }, ...data.categories].map((c) => (
                <FilterChip key={c.id ?? "all"} active={cat === c.id} onClick={() => setCat(c.id)}>
                  {c.name}
                </FilterChip>
              ))}
            </div>
          )}
        </div>
        {list.length ? (
          <List divided label="Productos">
            {list.map((p) => {
              const qty = cart[p.id] ?? 0;
              return (
                <li key={p.id} className="flex min-h-18 items-center gap-3 py-2">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className={cx("font-semibold", !p.available && "text-texto-suave")}>
                      {p.name}
                    </span>
                    <span className="tnum text-texto-medio">
                      {formatMoney(p.priceCents)}
                      {p.unit === "kg" ? " el kilo" : ""}
                      {p.available && <span className="text-exito"> · Hay</span>}
                    </span>
                  </div>
                  {!p.available && <Chip tone="neutro">No hay</Chip>}
                  {qty > 0 && (
                    <>
                      <IconButton label={`Sacar ${p.name}`} tone="soft" onClick={() => bump(p, -1)}>
                        <Minus aria-hidden />
                      </IconButton>
                      <span className="tnum min-w-8 text-center font-semibold">
                        {p.unit === "kg" ? formatQty(qty, "kg") : formatQty(qty)}
                      </span>
                    </>
                  )}
                  {p.available && (
                    <button
                      type="button"
                      aria-label={`Agregar ${p.name}`}
                      onClick={() => bump(p, 1)}
                      className="pui-iconbtn bg-marca-suave text-sobre-marca-suave"
                    >
                      <Plus aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </List>
        ) : (
          <EmptyState
            small
            title={t ? `No encontramos «${query.trim()}»` : "Todavía no hay productos"}
            body={t ? "Probá con otra palabra o mirá todas las categorías." : undefined}
            action={
              t || cat ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setCat(null);
                  }}
                >
                  Ver todo
                </Button>
              ) : undefined
            }
          />
        )}
      </div>
      {items.length > 0 && (
        <section
          aria-label="Tu pedido"
          className="fixed inset-x-0 bottom-0 z-20 flex flex-col gap-3 rounded-t-panel border-t border-borde bg-superficie px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-flota lg:sticky lg:inset-x-auto lg:top-6 lg:bottom-auto lg:self-start lg:rounded-card lg:border lg:p-6 lg:shadow-none"
        >
          <h2 className="pui-title pui-title--sm hidden lg:block">Tu pedido</h2>
          <ul className="m-0 hidden max-h-[40vh] list-none flex-col gap-2 overflow-y-auto p-0 lg:flex">
            {items.map((i) => (
              <li key={i.id} className="flex gap-3">
                <span className="tnum min-w-8 text-texto-suave">
                  {i.unit === "kg" ? formatQty(i.qty, "kg") : `${formatQty(i.qty)} ×`}
                </span>
                <span className="min-w-0 flex-1">{i.name}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline gap-3">
            <span className="flex-1 text-texto-suave">
              {plural(items.length, "producto", "productos")}
            </span>
            <output aria-label="Total del pedido" className="pui-money text-xl">
              {formatMoney(total)}
            </output>
          </div>
          <input
            aria-label="Tu nombre"
            placeholder="Tu nombre (opcional)"
            autoComplete="given-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="pui-input"
          />
          <LinkButton
            href={link}
            target="_blank"
            rel="noreferrer"
            size="lg"
            icon={<MessageCircle aria-hidden />}
          >
            Pedir por WhatsApp
          </LinkButton>
          <span className="text-center text-sm text-texto-suave">
            El total es aproximado: lo que va por peso se cobra según la balanza.
          </span>
        </section>
      )}
    </div>
  );
}
