import { formatDate, formatMoney } from "@mostrador/shared";
import { useState } from "react";
import type { ProductDetail } from "../../data/products";

type Step = { at: number; price: number; cost: number | null };

/** Los cambios de precio y costo del historial, del más viejo al de hoy. */
export function priceSteps(p: Pick<ProductDetail, "history" | "priceCents" | "costCents">): Step[] {
  const changes = [...p.history]
    .reverse()
    .filter((h) => h.after && ("priceCents" in h.after || "costCents" in h.after));
  const first = changes[0];
  if (!first) return [];
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  let price = num(first.before?.priceCents) ?? num(first.after?.priceCents) ?? p.priceCents;
  let cost = num(first.before?.costCents) ?? num(first.after?.costCents) ?? p.costCents ?? null;
  const out: Step[] = [];
  for (const h of changes) {
    price = num(h.after?.priceCents) ?? price;
    cost = num(h.after?.costCents) ?? cost;
    out.push({ at: new Date(h.createdAt).getTime(), price, cost });
  }
  // Cómo estaba antes del primer cambio.
  const before = num(first.before?.priceCents);
  if (before !== null)
    out.unshift({
      at: (out[0]?.at ?? 0) - 7 * 86_400_000,
      price: before,
      cost: num(first.before?.costCents) ?? out[0]?.cost ?? null,
    });
  return out;
}

const W = 300;
const H = 96;

/** Costo y precio en el tiempo: escalones, porque un precio vale hasta que se cambia. */
export function PriceChart({ p }: { p: ProductDetail }) {
  const steps = priceSteps(p);
  const [at, setAt] = useState<number | null>(null);
  // Sin cambios de precio no hay nada que graficar: no se muestra.
  if (steps.length < 2) return null;
  const last = steps[steps.length - 1] as Step;
  const first = steps[0] as Step;
  const end = Math.max(Date.now(), last.at + 86_400_000);
  const values = steps.flatMap((s) => (s.cost ? [s.price, s.cost] : [s.price]));
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pad = (max - min || max) * 0.12;
  const x = (t: number) => ((t - first.at) / (end - first.at)) * W;
  const y = (v: number) => H - ((v - min + pad) / (max - min + pad * 2)) * H;
  const path = (pick: (s: Step) => number | null) => {
    let d = "";
    for (const s of steps) {
      const v = pick(s);
      if (v === null) continue;
      d += d ? `H${x(s.at)}V${y(v)}` : `M${x(s.at)} ${y(v)}`;
    }
    return d && `${d}H${W}`;
  };
  const hasCost = steps.some((s) => s.cost);
  const shown = at === null ? last : (steps[at] as Step);
  const pick = (clientX: number, box: DOMRect) => {
    const t = first.at + ((clientX - box.left) / box.width) * (end - first.at);
    let i = steps.length - 1;
    while (i > 0 && (steps[i] as Step).at > t) i--;
    setAt(i);
  };
  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold">Precio y costo</span>
        <span className="text-texto-suave">
          {at === null ? "Hoy" : `Desde el ${formatDate(new Date(shown.at))}`}
        </span>
      </figcaption>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-live="off">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-marca" />
          Precio <strong className="tnum font-semibold">{formatMoney(shown.price)}</strong>
        </span>
        {hasCost && (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-texto-suave" />
            Costo{" "}
            <strong className="tnum font-semibold">
              {shown.cost ? formatMoney(shown.cost) : "sin dato"}
            </strong>
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-24 w-full touch-pan-y overflow-visible"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Precio y costo en el tiempo: ${steps
          .map((s) => `${formatDate(new Date(s.at))}, ${formatMoney(s.price)}`)
          .join("; ")}`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setAt(null)}
      >
        <line
          x1="0"
          x2={W}
          y1={H}
          y2={H}
          stroke="var(--pui-line)"
          vectorEffect="non-scaling-stroke"
        />
        {at !== null && (
          <line
            x1={x(shown.at)}
            x2={x(shown.at)}
            y1="0"
            y2={H}
            stroke="var(--pui-line-strong)"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {hasCost && (
          <path
            d={path((s) => s.cost)}
            fill="none"
            stroke="var(--pui-fg-3)"
            strokeWidth="2"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={path((s) => s.price)}
          fill="none"
          stroke="var(--pui-ink)"
          strokeWidth="2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="flex justify-between text-xs text-texto-suave">
        <span>{formatDate(new Date(first.at)).slice(0, 5)}</span>
        <span>hoy</span>
      </div>
    </figure>
  );
}
