import {
  formatMoney,
  formatQty,
  parseMoney,
  REMOVE_REASONS,
  type RemoveReason,
} from "@mostrador/shared";
import { GraduationCap } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { findByCode, localStock } from "../../data/catalog";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import type { LocalProduct } from "../../data/types";
import { productIndex } from "../../sell/searchIndex";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Sheet } from "../../ui/Sheet";

type Found = {
  product: LocalProduct;
  stock: number;
  /** Las otras presentaciones que comparten el stock (pack, unidad). */
  presentations: { id: string; name: string; priceCents: number }[];
};

async function describe(p: LocalProduct): Promise<Found> {
  const baseId = p.stockBaseId ?? p.id;
  const all = await localDb().products.toArray();
  const presentations = all
    .filter(
      (x) => x.id !== p.id && x.active !== false && (x.id === baseId || x.stockBaseId === baseId),
    )
    .map((x) => ({ id: x.id, name: x.name, priceCents: x.priceCents }));
  return { product: p, stock: await localStock(p), presentations };
}

/**
 * Consultar precio (F7): buscador con escáner que muestra precio, stock y presentaciones
 * sin tocar la venta en curso.
 */
export function PriceCheckDialog({
  code,
  version,
  onClose,
}: {
  /** El último código escaneado con la ventana abierta. */
  code: { value: string; at: number } | null;
  version: number;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalProduct[]>([]);
  const [found, setFound] = useState<Found | null>(null);
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void productIndex(version).then((idx) => {
      if (!cancelled) setResults(query.trim() ? idx.search(query, 6) : []);
    });
    return () => {
      cancelled = true;
    };
  }, [query, version]);

  useEffect(() => {
    if (!code) return;
    void (async () => {
      const p = await findByCode(code.value);
      setQuery("");
      if (p) {
        setMissing(null);
        setFound(await describe(p));
      } else {
        setFound(null);
        setMissing(code.value);
      }
    })();
  }, [code]);

  const pick = async (p: LocalProduct) => {
    setQuery("");
    setMissing(null);
    setFound(await describe(p));
  };

  const unit = (p: LocalProduct) =>
    p.saleUnit === "unit" ? "" : p.saleUnit === "100g" ? " los 100 g" : " el kilo";

  return (
    <Sheet
      open
      onClose={onClose}
      title="Consultar precio"
      footer={
        <Button variant="outline" onClick={onClose}>
          Volver a la venta <Key>Esc</Key>
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Escaneá o buscá"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) {
              e.preventDefault();
              void pick(results[0]);
            }
          }}
          hint="No cambia la venta en curso."
        />
        {results.length > 0 && (
          <List card label="Resultados de la consulta">
            {results.map((p) => (
              <Row
                key={p.id}
                dense
                title={p.name}
                trailing={formatMoney(p.priceCents)}
                onClick={() => void pick(p)}
              />
            ))}
          </List>
        )}
        {missing && (
          <Notice tone="warn" role="status">
            El código {missing} no está cargado.
          </Notice>
        )}
        {found && (
          <Card label="Precio consultado" tone="brand">
            <div className="flex flex-col gap-1">
              <span className="font-semibold">{found.product.name}</span>
              <span className="tnum text-4xl leading-tight font-semibold tracking-tight">
                {formatMoney(found.product.priceCents)}
                <span className="text-base font-medium">{unit(found.product)}</span>
              </span>
              {found.product.kind !== "service" && (
                <span className="pui-text">
                  Stock: {formatQty(found.stock, found.product.saleUnit === "unit" ? "unit" : "kg")}
                </span>
              )}
            </div>
            {found.presentations.length > 0 && (
              <ul className="m-0 list-none p-0">
                {found.presentations.map((x) => (
                  <li
                    key={x.id}
                    className="flex justify-between gap-3 border-t border-borde py-2.5"
                  >
                    <span>{x.name}</span>
                    <span className="tnum font-semibold">{formatMoney(x.priceCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </Sheet>
  );
}

/** Al quitar un ítem, con el interruptor prendido: el motivo queda en Actividad y en Caja. */
export function RemoveReasonDialog({
  description,
  onPick,
  onClose,
}: {
  description: string;
  onPick: (reason: RemoveReason) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={`Quitar ${description}`}>
      <p className="pui-text mb-3 text-texto-suave">¿Por qué se quita?</p>
      <List card label="Motivos">
        {(Object.entries(REMOVE_REASONS) as [RemoveReason, string][]).map(([k, label], i) => (
          <li key={k}>
            <button
              type="button"
              className="pui-row"
              data-autofocus={i === 0 || undefined}
              onClick={() => onPick(k)}
            >
              <span className="pui-row__title">{label}</span>
            </button>
          </li>
        ))}
      </List>
    </Sheet>
  );
}

/** "Precio al cobrar": se tipea el importe del producto (como F3 Varios, con su stock). */
export function PriceAtCheckoutDialog({
  product,
  onAdd,
  onClose,
}: {
  product: LocalProduct;
  onAdd: (priceCents: number) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const cents = parseMoney(amount);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (cents && cents > 0) onAdd(cents);
  };
  return (
    <Sheet open onClose={onClose} title={product.name}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          label="Importe"
          inputMode="decimal"
          autoFocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={product.priceCents ? String(product.priceCents / 100) : "1500"}
          hint={cents ? formatMoney(cents) : "Este producto se cobra con el precio del momento."}
        />
        <Button type="submit" size="lg" disabled={!cents}>
          Agregar <Key>Enter</Key>
        </Button>
      </form>
    </Sheet>
  );
}

/** Un producto con variantes: se elige cuál (sabor, color, talle), cada una con su stock. */
export function VariantPickerDialog({
  product,
  variants,
  onPick,
  onClose,
}: {
  product: LocalProduct;
  variants: { product: LocalProduct; stock: number }[];
  onPick: (p: LocalProduct) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={product.name}>
      <p className="pui-text mb-3 text-texto-suave">¿Cuál lleva?</p>
      <List card label="Variantes">
        {variants.map((v, i) => (
          <li key={v.product.id}>
            <button
              type="button"
              className="pui-row"
              data-autofocus={i === 0 || undefined}
              onClick={() => onPick(v.product)}
            >
              <span className="pui-row__body">
                <span className="pui-row__title">{v.product.variantName ?? v.product.name}</span>
              </span>
              <span className="text-texto-suave">{formatQty(v.stock)} en stock</span>
            </button>
          </li>
        ))}
      </List>
    </Sheet>
  );
}

const TUTORIAL_DONE = "mostrador.tutorialDone";

/**
 * Tutorial de la bienvenida, en Vender: un aviso con el paso que sigue. No toma el foco
 * (la pistola y el buscador siguen andando igual).
 */
export function TutorialBanner({
  version,
  hasLines,
  sold,
}: {
  version: number;
  hasLines: boolean;
  sold: boolean;
}) {
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(TUTORIAL_DONE) === "1";
    } catch {
      return false;
    }
  });
  const [didSell, setDidSell] = useState(false);
  useEffect(() => {
    if (sold) setDidSell(true);
  }, [sold]);
  const on = useLive(
    async () =>
      ((await localDb().settings.get("onboarding"))?.value as { welcome?: string } | undefined)
        ?.welcome === "tutorial",
    [version],
    false,
  );
  if (!on || closed) return null;
  const finish = () => {
    try {
      localStorage.setItem(TUTORIAL_DONE, "1");
    } catch {}
    setClosed(true);
  };
  const step = didSell ? 3 : hasLines ? 2 : 1;
  const text =
    step === 1
      ? "Paso 1 de 3 · Escaneá un producto o buscalo por nombre. Si no está cargado, lo das de alta ahí mismo."
      : step === 2
        ? "Paso 2 de 3 · Cobrá: F12, o Enter dos veces con el buscador vacío."
        : "Paso 3 de 3 · ¡Listo, primera venta hecha! Seguí con los primeros pasos en Inicio.";
  return (
    <Notice
      role="status"
      aria-label="Tutorial"
      tone="ok"
      icon={GraduationCap}
      action={
        <button
          type="button"
          tabIndex={-1}
          className="pui-btn pui-btn--ghost pui-btn--sm"
          onClick={finish}
        >
          {step === 3 ? "Terminar" : "Salir del tutorial"}
        </button>
      }
    >
      {text}
    </Notice>
  );
}
