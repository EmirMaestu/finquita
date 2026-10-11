import {
  formatMoney,
  formatQty,
  parseMoney,
  REMOVE_REASONS,
  type RemoveReason,
} from "@mostrador/shared";
import { type FormEvent, useEffect, useState } from "react";
import { findByCode, localStock } from "../../data/catalog";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import type { LocalProduct } from "../../data/types";
import { productIndex } from "../../sell/searchIndex";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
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
    <Sheet open onClose={onClose} title="Consultar precio">
      <div className="flex flex-col gap-3">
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
          <ul aria-label="Resultados de la consulta" className="m-0 flex list-none flex-col p-0">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => void pick(p)}
                  className="flex min-h-11 w-full items-center gap-3 border-b border-borde text-left text-sm"
                >
                  <span className="flex-1">{p.name}</span>
                  <span className="tnum font-semibold">{formatMoney(p.priceCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {missing && (
          <div role="status" className="rounded-lg bg-neutro-suave px-3 py-2.5 text-sm">
            El código {missing} no está cargado.
          </div>
        )}
        {found && (
          <section
            aria-label="Precio consultado"
            className="flex flex-col gap-1 rounded-card border border-borde p-4"
          >
            <span className="text-base font-semibold">{found.product.name}</span>
            <span className="tnum text-[32px] leading-none font-semibold tracking-[-.02em]">
              {formatMoney(found.product.priceCents)}
              <span className="text-base font-normal text-texto-suave">{unit(found.product)}</span>
            </span>
            {found.product.kind !== "service" && (
              <span className="text-sm text-texto-suave">
                Stock: {formatQty(found.stock, found.product.saleUnit === "unit" ? "unit" : "kg")}
              </span>
            )}
            {found.presentations.length > 0 && (
              <ul className="m-0 mt-2 list-none p-0 text-sm">
                {found.presentations.map((x) => (
                  <li key={x.id} className="flex justify-between border-t border-borde py-1.5">
                    <span>{x.name}</span>
                    <span className="tnum font-semibold">{formatMoney(x.priceCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <Button variant="secondary" onClick={onClose}>
          Volver a la venta · Esc
        </Button>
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
      <div className="flex flex-col gap-2">
        <p className="m-0 text-sm text-texto-suave">¿Por qué se quita?</p>
        {(Object.entries(REMOVE_REASONS) as [RemoveReason, string][]).map(([k, label], i) => (
          <Button
            key={k}
            variant="secondary"
            size="lg"
            autoFocus={i === 0}
            onClick={() => onPick(k)}
          >
            {label}
          </Button>
        ))}
      </div>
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
      <form onSubmit={submit} className="flex flex-col gap-3">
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
          Agregar · Enter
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
      <div className="flex flex-col gap-2">
        <p className="m-0 text-sm text-texto-suave">¿Cuál?</p>
        {variants.map((v, i) => (
          <Button
            key={v.product.id}
            variant="secondary"
            size="lg"
            autoFocus={i === 0}
            onClick={() => onPick(v.product)}
          >
            {v.product.variantName ?? v.product.name}
            <span className="ml-2 text-sm font-normal text-texto-suave">
              {formatQty(v.stock)} en stock
            </span>
          </Button>
        ))}
      </div>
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
    <div
      role="status"
      aria-label="Tutorial"
      className="flex items-center gap-3 rounded-lg border border-primario bg-primario-suave px-3.5 py-2.5 text-[13px] font-medium"
    >
      <span className="flex-1">{text}</span>
      <button type="button" tabIndex={-1} className="font-semibold" onClick={finish}>
        {step === 3 ? "Terminar" : "Salir del tutorial"}
      </button>
    </div>
  );
}
