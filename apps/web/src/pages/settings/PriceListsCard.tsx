import { formatMoney, parseMoney, plural } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { useState } from "react";
import { ApiError, api } from "../../data/api";
import type { LocalProduct } from "../../data/types";
import { syncEngine } from "../../sync";
import { Button, IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { ProductPicker } from "../../ui/ProductPicker";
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
    <Card
      title="Listas de precios de venta"
      detail="La minorista es el precio de cada producto. Las otras listas toman un % sobre la minorista y, si querés, un precio propio por producto. Cada cliente puede tener la suya."
    >
      {q.isPending ? (
        <SkeletonList rows={2} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        (q.data?.length ?? 0) > 0 && (
          <List card label="Listas">
            {q.data?.map((l) => (
              <ListRow key={l.id} list={l} onChanged={refresh} />
            ))}
          </List>
        )
      )}
      <form
        className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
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
        <Button
          type="submit"
          variant="outline"
          size="lg"
          disabled={!name.trim()}
          busy={create.isPending}
          busyLabel="Creando…"
        >
          Crear lista
        </Button>
      </form>
    </Card>
  );
}

function ListRow({ list, onChanged }: { list: PriceList; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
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
  const cents = parseMoney(price);
  return (
    <li>
      <button type="button" className="pui-row" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="pui-row__body">
          <span className="pui-row__title">{list.name}</span>
          <span className="pui-row__sub">
            {plural(list.items.length, "precio propio", "precios propios")} ·{" "}
            {plural(list.customers, "cliente", "clientes")}
          </span>
        </span>
        <span className="tnum font-semibold">
          {list.percentBp
            ? `${list.percentBp > 0 ? "+" : "−"}${pctText(Math.abs(list.percentBp))} %`
            : "Igual"}
        </span>
        <ChevronDown
          aria-hidden
          className={cx("pui-row__chev transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="mx-3 mb-4 flex flex-col gap-4 rounded-card bg-fondo-suave p-4">
          <TextField
            label="% sobre la minorista"
            inputMode="decimal"
            defaultValue={pctText(list.percentBp)}
            onBlur={(e) =>
              pctBp(e.target.value) !== list.percentBp &&
              patch.mutate({ percentBp: pctBp(e.target.value) })
            }
            hint="Para lo que no tiene precio propio. Negativo es descuento: -10 es 10 % menos."
          />
          {list.items.length > 0 && (
            <List card label={`Precios propios de ${list.name}`} className="bg-superficie">
              {list.items.map((i) => (
                <Row
                  key={i.productId}
                  dense
                  title={i.name}
                  detail={`Minorista ${formatMoney(i.retailCents)}`}
                  trailing={formatMoney(i.priceCents)}
                  actions={
                    <IconButton
                      label={`Sacar ${i.name} de ${list.name}`}
                      onClick={() => item.mutate({ productId: i.productId, priceCents: null })}
                    >
                      <X aria-hidden />
                    </IconButton>
                  }
                />
              ))}
            </List>
          )}
          {pick ? (
            <form
              className="flex flex-wrap items-start gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (cents) item.mutate({ productId: pick.id, priceCents: cents });
              }}
            >
              <TextField
                label={`Precio de ${pick.name}`}
                inputMode="decimal"
                autoFocus
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                hint={`Minorista ${formatMoney(pick.priceCents)}`}
                className="min-w-48 flex-1"
              />
              <div className="flex gap-2 sm:pt-7">
                <Button type="submit" size="lg" disabled={!cents || item.isPending}>
                  Guardar
                </Button>
                <Button variant="outline" size="lg" onClick={() => setPick(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <ProductPicker label="Agregar precio propio" onPick={setPick} />
          )}
          <Button
            variant="danger-soft"
            size="sm"
            className="self-start"
            disabled={remove.isPending}
            onClick={async () => {
              const ok = await askConfirm({
                title: `¿Dar de baja la lista ${list.name}?`,
                body: list.customers
                  ? "Los clientes que la tienen vuelven a la lista minorista."
                  : "Los precios propios de la lista se pierden.",
                confirm: "Dar de baja",
                danger: true,
              });
              if (ok) remove.mutate();
            }}
          >
            Dar de baja la lista
          </Button>
        </div>
      )}
    </li>
  );
}
