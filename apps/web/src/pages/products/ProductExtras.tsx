import { formatMoney, formatQty } from "@mostrador/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, api } from "../../data/api";
import { localStock } from "../../data/catalog";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import type { LocalProduct } from "../../data/types";
import { syncEngine } from "../../sync";
import { useSyncStatus } from "../../sync/status";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { toast } from "../../ui/toast";

export type ComboItem = { productId: string; qty: number; name: string };

/** Busca productos en la copia local (para componentes y precios propios). */
function useLocalSearch(query: string, keep: (p: LocalProduct) => boolean) {
  const [found, setFound] = useState<LocalProduct[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: el filtro es estable por pantalla
  useEffect(() => {
    const t = query.trim().toLowerCase();
    if (t.length < 2) {
      setFound([]);
      return;
    }
    void localDb()
      .products.filter((p) => p.active !== false && keep(p) && p.name.toLowerCase().includes(t))
      .limit(6)
      .toArray()
      .then(setFound);
  }, [query]);
  return found;
}

/** Componentes de un combo: qué productos y cuántos de cada uno salen al venderlo. */
export function ComboEditor({
  items,
  onChange,
  selfId,
}: {
  items: ComboItem[];
  onChange: (items: ComboItem[]) => void;
  selfId?: string;
}) {
  const [query, setQuery] = useState("");
  const found = useLocalSearch(query, (p) => p.kind !== "combo" && p.id !== selfId);
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 lg:col-span-2">
      <legend className="text-sm font-semibold">Componentes del combo</legend>
      {items.length === 0 && (
        <div className="text-sm text-texto-suave">
          Agregá los productos que trae: al venderlo se descuenta el stock de cada uno.
        </div>
      )}
      {items.map((it) => (
        <div key={it.productId} className="flex items-center gap-2 text-sm">
          <input
            aria-label={`Cantidad de ${it.name}`}
            inputMode="decimal"
            className="h-9 w-16 rounded-lg border border-borde px-2 text-right"
            value={String(it.qty).replace(".", ",")}
            onChange={(e) => {
              const n = Number(e.target.value.replace(",", "."));
              onChange(
                items.map((x) =>
                  x.productId === it.productId ? { ...x, qty: n > 0 ? n : x.qty } : x,
                ),
              );
            }}
          />
          <span className="flex-1">× {it.name}</span>
          <button
            type="button"
            aria-label={`Sacar ${it.name}`}
            className="text-texto-suave"
            onClick={() => onChange(items.filter((x) => x.productId !== it.productId))}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
      <TextField
        label="Agregar componente"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscá un producto"
      />
      {found.map((p) => (
        <button
          key={p.id}
          type="button"
          className="flex min-h-10 items-center justify-between border-b border-borde text-left text-sm"
          onClick={() => {
            if (!items.some((x) => x.productId === p.id))
              onChange([...items, { productId: p.id, qty: 1, name: p.name }]);
            setQuery("");
          }}
        >
          <span>{p.name}</span>
          <span className="tnum">{formatMoney(p.priceCents)}</span>
        </button>
      ))}
    </fieldset>
  );
}

/** Los componentes de un combo que ya está en la copia local, con sus nombres. */
export async function localComboItems(id: string): Promise<ComboItem[]> {
  const db = localDb();
  const p = await db.products.get(id);
  const out: ComboItem[] = [];
  for (const it of p?.comboItems ?? []) {
    const c = await db.products.get(it.productId);
    out.push({ ...it, name: c?.name ?? "Producto" });
  }
  return out;
}

/** Ficha: lo que trae el combo y cuántos alcanzan con el stock de hoy. */
export function ComboSummary({ id }: { id: string }) {
  const { version } = useSyncStatus();
  const data = useLive(
    async () => {
      const p = await localDb().products.get(id);
      return { items: await localComboItems(id), stock: p ? await localStock(p) : 0 };
    },
    [id, version],
    { items: [] as ComboItem[], stock: 0 },
  );
  return (
    <div className="flex items-start justify-between gap-3 border-b border-borde py-2 text-sm">
      <span className="text-texto-suave">Combo</span>
      <span className="text-right">
        {data.items.map((i) => `${formatQty(i.qty)} × ${i.name}`).join(", ") || "Sin componentes"}
        <span className="block text-xs text-texto-suave">
          Alcanza para {formatQty(data.stock)} con el stock de los componentes
        </span>
      </span>
    </div>
  );
}

/** Variantes del producto (sabor, color, talle): cada una con su stock y su código. */
export function VariantsCard({
  product,
  canEdit,
}: {
  product: { id: string; name: string; priceCents: number };
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const { version } = useSyncStatus();
  const variants = useLive(
    async () => {
      const vs = await localDb()
        .products.filter((x) => x.variantOfId === product.id && x.active !== false)
        .toArray();
      return Promise.all(
        vs
          .sort((a, b) => (a.variantName ?? "").localeCompare(b.variantName ?? ""))
          .map(async (v) => ({ v, stock: await localStock(v) })),
      );
    },
    [product.id, version],
    [] as { v: LocalProduct; stock: number }[],
  );
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [stock, setStock] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api("/api/products", {
        body: {
          variantOfId: product.id,
          variantName: name.trim(),
          barcodes: code.trim() ? [code.trim()] : [],
          ...(Number(stock.replace(",", ".")) > 0
            ? { initialStock: Number(stock.replace(",", ".")) }
            : {}),
        },
      }),
    onSuccess: async () => {
      setName("");
      setCode("");
      setStock("");
      toast({ text: "Variante agregada" });
      await qc.invalidateQueries({ queryKey: ["products"] });
      void syncEngine().kick();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  return (
    <section
      aria-label="Variantes"
      className="mt-3 flex flex-col gap-2 rounded-lg border border-borde p-3"
    >
      <div className="text-sm font-semibold">Variantes</div>
      <p className="m-0 text-xs text-texto-suave">
        Sabor, color o talle: cada una tiene su stock y su código, con el precio del producto (
        {formatMoney(product.priceCents)}).
      </p>
      {variants.map(({ v, stock: s }) => (
        <div key={v.id} className="flex justify-between border-b border-borde py-1.5 text-sm">
          <span>{v.variantName}</span>
          <span className="tnum text-texto-suave">{formatQty(s)} en stock</span>
        </div>
      ))}
      {canEdit && (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_90px_auto] sm:items-end">
          <TextField
            label="Variante"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chocolate"
          />
          <TextField
            label="Código"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Opcional"
          />
          <TextField
            label="Stock"
            inputMode="decimal"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
          />
          <Button disabled={!name.trim() || add.isPending} onClick={() => add.mutate()}>
            Agregar
          </Button>
        </div>
      )}
    </section>
  );
}
