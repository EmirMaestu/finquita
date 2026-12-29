import { formatMoney, formatQty } from "@mostrador/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { ApiError, api } from "../../data/api";
import { localStock } from "../../data/catalog";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import type { LocalProduct } from "../../data/types";
import { syncEngine } from "../../sync";
import { useSyncStatus } from "../../sync/status";
import { Button, IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { CellInput, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { ProductPicker } from "../../ui/ProductPicker";
import { toast } from "../../ui/toast";

export type ComboItem = { productId: string; qty: number; name: string };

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
  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0 lg:col-span-2">
      <legend className="pui-field__label mb-2 p-0">Componentes del combo</legend>
      {items.length === 0 ? (
        <p className="pui-text text-texto-suave">
          Agregá los productos que trae: al venderlo se descuenta el stock de cada uno.
        </p>
      ) : (
        <List card label="Componentes">
          {items.map((it) => (
            <li key={it.productId} className="flex min-h-16 items-center gap-3 px-4 py-2">
              <CellInput
                aria-label={`Cantidad de ${it.name}`}
                inputMode="decimal"
                className="w-20"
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
              <span className="min-w-0 flex-1">× {it.name}</span>
              <IconButton
                label={`Sacar ${it.name}`}
                onClick={() => onChange(items.filter((x) => x.productId !== it.productId))}
              >
                <X aria-hidden />
              </IconButton>
            </li>
          ))}
        </List>
      )}
      <ProductPicker
        label="Agregar componente"
        keep={(p) => p.kind !== "combo" && p.id !== selfId}
        onPick={(p) => {
          if (!items.some((x) => x.productId === p.id))
            onChange([...items, { productId: p.id, qty: 1, name: p.name }]);
        }}
      />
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
    <Card label="Combo" title="Qué trae">
      {data.items.length ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {data.items.map((i) => (
            <li key={i.productId} className="flex gap-3">
              <span className="tnum min-w-10 font-semibold">{formatQty(i.qty)} ×</span>
              <span>{i.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pui-text text-texto-suave">Sin componentes</p>
      )}
      <p className="pui-text pui-text--sm text-texto-suave">
        Alcanza para {formatQty(data.stock)} con el stock de los componentes.
      </p>
    </Card>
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
    <Card
      title="Variantes"
      detail={`Sabor, color o talle: cada una tiene su stock y su código, con el precio del producto (${formatMoney(product.priceCents)}).`}
    >
      {variants.length > 0 && (
        <List divided label="Variantes cargadas">
          {variants.map(({ v, stock: s }) => (
            <Row key={v.id} dense title={v.variantName} trailing={`${formatQty(s)} en stock`} />
          ))}
        </List>
      )}
      {canEdit && (
        <form
          className="grid grid-cols-2 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) add.mutate();
          }}
        >
          <TextField
            label="Variante"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chocolate"
            className="col-span-2"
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
            placeholder="0"
          />
          <Button
            type="submit"
            variant="secondary"
            className="col-span-2 justify-self-start"
            disabled={!name.trim()}
            busy={add.isPending}
            busyLabel="Agregando…"
          >
            Agregar
          </Button>
        </form>
      )}
    </Card>
  );
}
