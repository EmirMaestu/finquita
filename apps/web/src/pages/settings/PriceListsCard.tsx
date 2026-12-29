import { formatMoney, parseMoney } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, api } from "../../data/api";
import { localDb } from "../../data/db";
import type { LocalProduct } from "../../data/types";
import { syncEngine } from "../../sync";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";

type PriceList = {
  id: string;
  name: string;
  percentBp: number;
  active: boolean;
  customers: number;
  items: { productId: string; name: string; priceCents: number; retailCents: number }[];
};

const pctText = (bp: number) => String(bp / 100).replace(".", ",");
const pctBp = (s: string) => Math.round((Number(s.replace(",", ".")) || 0) * 100);

const fail = (e: unknown) =>
  toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" });

/**
 * Listas de precios de venta (spec-cambios C2): además de la minorista, listas como
 * "Mayorista" con un % sobre la minorista y precios propios por producto.
 */
export function PriceListsCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["price-lists"],
    queryFn: () => api<PriceList[]>("/api/price-lists"),
  });
  const [name, setName] = useState("");
  const [pct, setPct] = useState("");
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["price-lists"] });
    // Que Vender la tenga enseguida (también sin conexión después).
    void syncEngine().kick();
  };
  const create = useMutation({
    mutationFn: () =>
      api("/api/price-lists", { body: { name: name.trim(), percentBp: pctBp(pct) } }),
    onSuccess: async () => {
      setName("");
      setPct("");
      toast({ text: "Lista creada" });
      await refresh();
    },
    onError: fail,
  });
  return (
    <section
      aria-label="Listas de precios de venta"
      className="flex flex-col gap-3 rounded-card border border-borde bg-superficie p-4"
    >
      <h3 className="m-0 text-base font-semibold">Listas de precios de venta</h3>
      <p className="m-0 text-sm text-texto-suave">
        La minorista es el precio de cada producto. Las otras listas toman un % sobre la minorista
        y, si querés, un precio propio por producto. Cada cliente puede tener la suya.
      </p>
      {q.isPending ? (
        <SkeletonList rows={2} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        (q.data ?? []).map((l) => <ListRow key={l.id} list={l} onChanged={refresh} />)
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto] sm:items-end">
        <TextField
          label="Nombre de la lista"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Mayorista"
        />
        <TextField
          label="% sobre la minorista"
          inputMode="decimal"
          value={pct}
          onChange={(e) => setPct(e.target.value)}
          placeholder="-10"
        />
        <Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate()}>
          Crear lista
        </Button>
      </div>
    </section>
  );
}

function ListRow({ list, onChanged }: { list: PriceList; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<LocalProduct[]>([]);
  const [pick, setPick] = useState<LocalProduct | null>(null);
  const [price, setPrice] = useState("");
  const patch = useMutation({
    mutationFn: (body: object) => api(`/api/price-lists/${list.id}`, { method: "PATCH", body }),
    onSuccess: onChanged,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api(`/api/price-lists/${list.id}`, { method: "DELETE" }),
    onSuccess: onChanged,
    onError: fail,
  });
  const item = useMutation({
    mutationFn: (a: { productId: string; priceCents: number | null }) =>
      api(`/api/price-lists/${list.id}/items/${a.productId}`, {
        method: "PUT",
        body: { priceCents: a.priceCents },
      }),
    onSuccess: async () => {
      setPick(null);
      setPrice("");
      await onChanged();
    },
    onError: fail,
  });
  useEffect(() => {
    const t = query.trim().toLowerCase();
    if (t.length < 2) {
      setFound([]);
      return;
    }
    void localDb()
      .products.filter((p) => p.active !== false && p.name.toLowerCase().includes(t))
      .limit(6)
      .toArray()
      .then(setFound);
  }, [query]);
  const cents = parseMoney(price);
  return (
    <div className="rounded-lg border border-borde">
      <button
        type="button"
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="flex-1 font-semibold">{list.name}</span>
        <span className="text-sm text-texto-suave">
          {list.percentBp ? `${list.percentBp > 0 ? "+" : ""}${pctText(list.percentBp)} %` : "="} ·{" "}
          {list.items.length} precios propios · {list.customers} clientes
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-borde p-3">
          <TextField
            label="% sobre la minorista"
            inputMode="decimal"
            defaultValue={pctText(list.percentBp)}
            onBlur={(e) =>
              pctBp(e.target.value) !== list.percentBp &&
              patch.mutate({ percentBp: pctBp(e.target.value) })
            }
            hint="Para lo que no tiene precio propio. Negativo es descuento: -10 = 10 % menos."
          />
          {list.items.length > 0 && (
            <ul aria-label={`Precios propios de ${list.name}`} className="m-0 list-none p-0">
              {list.items.map((i) => (
                <li
                  key={i.productId}
                  className="flex items-center gap-3 border-b border-borde py-1.5 text-sm"
                >
                  <span className="flex-1">{i.name}</span>
                  <span className="text-texto-suave">Minorista {formatMoney(i.retailCents)}</span>
                  <span className="tnum font-semibold">{formatMoney(i.priceCents)}</span>
                  <button
                    type="button"
                    aria-label={`Sacar ${i.name} de ${list.name}`}
                    onClick={() => item.mutate({ productId: i.productId, priceCents: null })}
                    className="text-texto-suave"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pick ? (
            <div className="flex items-end gap-2">
              <TextField
                label={`Precio de ${pick.name}`}
                inputMode="decimal"
                autoFocus
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                hint={`Minorista ${formatMoney(pick.priceCents)}`}
                className="flex-1"
              />
              <Button
                disabled={!cents || item.isPending}
                onClick={() => cents && item.mutate({ productId: pick.id, priceCents: cents })}
              >
                Guardar
              </Button>
              <Button variant="secondary" onClick={() => setPick(null)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <TextField
                label="Agregar precio propio"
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
                    setPick(p);
                    setQuery("");
                  }}
                >
                  <span>{p.name}</span>
                  <span className="tnum">{formatMoney(p.priceCents)}</span>
                </button>
              ))}
            </div>
          )}
          <Button
            variant="danger"
            className="self-start"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
          >
            Dar de baja la lista
          </Button>
        </div>
      )}
    </div>
  );
}
