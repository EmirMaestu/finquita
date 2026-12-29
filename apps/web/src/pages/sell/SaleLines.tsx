import { type CartLine, formatMoney, formatQty, lineAmount } from "@mostrador/shared";
import { Minus, Plus, Trash2, TriangleAlert } from "lucide-react";
import { IconButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Key } from "../../ui/Key";

export type LineWarning = { lineId: string; text: string };

// Tailwind necesita ver las clases completas en el código: no armarlas por partes.
const COLS = "grid-cols-[minmax(0,1fr)_8.5rem_6rem_6.75rem_2.5rem]";
const STEP = "pui-iconbtn size-9 min-h-9 min-w-9 text-texto-medio disabled:opacity-30";

/** Vende sin stock según el sistema: no frena la venta, pide que se decida. */
function StockWarning({
  text,
  keys,
  onKeep,
  onRemove,
}: {
  text: string;
  keys: boolean;
  onKeep: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="mx-3 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-ui bg-alerta-suave px-4 py-3 text-sm text-alerta">
      <TriangleAlert size={18} aria-hidden className="shrink-0 self-start" />
      <span className="min-w-0 flex-1 basis-56">{text}</span>
      <span className="flex gap-2">
        <button
          type="button"
          onClick={onKeep}
          className="pui-btn pui-btn--outline pui-btn--sm border-current text-current"
        >
          Vender igual {keys && <Key>Enter</Key>}
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="pui-btn pui-btn--ghost pui-btn--sm text-current"
        >
          Quitar {keys && <Key>Supr</Key>}
        </button>
      </span>
    </div>
  );
}

/** Líneas del ticket en la Mac: producto, cantidad con − / +, unitario, subtotal y quitar (44 px). */
export function SaleTable({
  lines,
  selected,
  onSelect,
  warnings,
  onDismissWarning,
  onQty,
  onRemove,
}: {
  lines: CartLine[];
  selected: string | null;
  onSelect: (id: string) => void;
  warnings: LineWarning[];
  onDismissWarning: (lineId: string) => void;
  onQty: (lineId: string, dir: 1 | -1) => void;
  onRemove: (lineId: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-borde">
      <div
        className={cx(
          "grid min-h-10 items-center gap-2 border-b border-borde bg-fondo-suave pr-2 pl-4 text-sm font-medium text-texto-suave",
          COLS,
        )}
      >
        <span>Producto</span>
        <span className="text-center">Cantidad</span>
        <span className="text-right">Unitario</span>
        <span className="text-right">Subtotal</span>
        <span className="sr-only">Quitar</span>
      </div>
      <ul className="m-0 list-none divide-y divide-borde p-0" aria-label="Líneas de la venta">
        {lines.map((l) => {
          const w = warnings.find((x) => x.lineId === l.id);
          const on = l.id === selected;
          return (
            <li
              key={l.id}
              data-selected={on || undefined}
              className={cx(on && "bg-marca-suave text-sobre-marca-suave")}
            >
              <div className={cx("grid min-h-13 items-center gap-2 pr-2 pl-4", COLS)}>
                <button
                  type="button"
                  onClick={() => onSelect(l.id)}
                  className="flex h-full min-w-0 flex-col justify-center border-0 bg-transparent p-0 text-left"
                >
                  <span className="w-full truncate font-semibold">{l.description}</span>
                  {(l.priceListName || l.discountCents > 0 || l.note) && (
                    <span className="w-full truncate text-xs text-texto-medio">
                      {[
                        l.priceListName,
                        l.discountCents > 0 && `Descuento −${formatMoney(l.discountCents)}`,
                        l.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </button>
                {l.kind === "promo" ? (
                  <span className="tnum text-center">{formatQty(l.qty, l.unit)}</span>
                ) : (
                  <span className="flex items-center justify-between">
                    <button
                      type="button"
                      aria-label={`Restar ${l.description}`}
                      onClick={() => onQty(l.id, -1)}
                      // Con una sola unidad, "−" no borra la línea: para eso está Quitar (ronda 3).
                      disabled={l.qty <= 1}
                      title={l.qty <= 1 ? "Para sacarlo, Quitar o Supr" : undefined}
                      className={STEP}
                    >
                      <Minus aria-hidden />
                    </button>
                    <span className="tnum text-center font-semibold">
                      {formatQty(l.qty, l.unit)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Sumar ${l.description}`}
                      onClick={() => onQty(l.id, 1)}
                      className={STEP}
                    >
                      <Plus aria-hidden />
                    </button>
                  </span>
                )}
                <span className="tnum text-right text-texto-medio">
                  {formatMoney(l.unitPriceCents)}
                </span>
                <span className="tnum text-right font-semibold">{formatMoney(lineAmount(l))}</span>
                {l.kind === "promo" ? (
                  <span />
                ) : (
                  <button
                    type="button"
                    aria-label={`Quitar ${l.description}`}
                    onClick={() => onRemove(l.id)}
                    className="pui-iconbtn size-9 min-h-9 min-w-9 text-texto-suave hover:bg-peligro-suave hover:text-peligro"
                  >
                    <Trash2 aria-hidden />
                  </button>
                )}
              </div>
              {w && (
                <StockWarning
                  text={w.text}
                  keys={on}
                  onKeep={() => onDismissWarning(l.id)}
                  onRemove={() => onRemove(l.id)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Líneas en el iPhone: stepper − / + y quitar. */
export function SaleList({
  lines,
  onQty,
  onEditQty,
  onRemove,
  warnings,
  onDismissWarning,
}: {
  lines: CartLine[];
  onQty: (id: string, dir: 1 | -1) => void;
  /** Tocar el número: teclado para poner la cantidad de una. */
  onEditQty?: (id: string) => void;
  onRemove: (id: string) => void;
  warnings: LineWarning[];
  onDismissWarning: (lineId: string) => void;
}) {
  return (
    <ul className="m-0 list-none divide-y divide-borde p-0" aria-label="Líneas de la venta">
      {lines.map((l) => {
        const w = warnings.find((x) => x.lineId === l.id);
        return (
          <li key={l.id}>
            <div className="flex flex-col gap-1 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold">{l.description}</span>
                <span className="tnum font-semibold">{formatMoney(lineAmount(l))}</span>
              </div>
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="min-w-0 text-sm text-texto-suave">
                  {l.unit === "unit"
                    ? `${formatMoney(l.unitPriceCents)} cada uno`
                    : `${formatQty(l.qty, l.unit)} × ${formatMoney(l.unitPriceCents)}`}
                  {l.priceListName ? ` · ${l.priceListName}` : ""}
                  {l.discountCents > 0 ? ` · −${formatMoney(l.discountCents)}` : ""}
                </span>
                {l.kind === "promo" ? null : (
                  <span className="flex shrink-0 items-center gap-1">
                    <IconButton label={`Quitar ${l.description}`} onClick={() => onRemove(l.id)}>
                      <Trash2 aria-hidden />
                    </IconButton>
                    {l.unit === "unit" && (
                      <span className="pui-stepper">
                        <button
                          type="button"
                          aria-label={`Restar ${l.description}`}
                          disabled={l.qty <= 1}
                          onClick={() => onQty(l.id, -1)}
                          className="pui-iconbtn"
                        >
                          <Minus aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label={`Cantidad de ${l.description}: ${l.qty}. Tocá para cambiarla`}
                          onClick={() => onEditQty?.(l.id)}
                          className="pui-stepper__value tnum min-h-11 min-w-10 border-0 bg-transparent"
                        >
                          {l.qty}
                        </button>
                        <button
                          type="button"
                          aria-label={`Sumar ${l.description}`}
                          onClick={() => onQty(l.id, 1)}
                          className="pui-iconbtn"
                        >
                          <Plus aria-hidden />
                        </button>
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
            {w && (
              <div className="-mx-3">
                <StockWarning
                  text={w.text}
                  keys={false}
                  onKeep={() => onDismissWarning(l.id)}
                  onRemove={() => onRemove(l.id)}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
