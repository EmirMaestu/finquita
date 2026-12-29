import { formatMoney } from "@mostrador/shared";
import { type CSSProperties, useState } from "react";
import { cx } from "./cx";
import { keepMoney } from "./Money";

export type BarPoint = {
  label: string;
  value: number;
  previous?: number | null;
  /** Nombre completo para el cartelito, si el rótulo del eje es corto. */
  name?: string;
};

/** "$ 250 mil", "$ 1,2 M": para el eje, donde el monto entero no entra. */
export function shortMoney(cents: number): string {
  const n = cents / 100;
  const f = (x: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(x);
  if (Math.abs(n) >= 1_000_000) return `$\u00a0${f(n / 1_000_000)} M`;
  if (Math.abs(n) >= 1_000) return `$\u00a0${f(n / 1_000)} mil`;
  return `$\u00a0${f(n)}`;
}

/** Marcas redondas del eje, de 0 al máximo (3 o 4 líneas). */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0];
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((k) => k * pow >= raw) ?? 10) * pow;
  const out: number[] = [];
  for (let v = 0; v < max + step; v += step) out.push(v);
  return out;
}

/**
 * Barras de un período. El anterior va detrás, más ancho y gris: se ve si se pasó sin duplicar
 * las barras. Al pasar o tocar una columna aparecen los montos.
 */
export function BarChart({
  label,
  points,
  valueLabel,
  previousLabel,
  previousAs = "bar",
  className,
}: {
  /** Nombre para el lector de pantalla. */
  label: string;
  points: BarPoint[];
  valueLabel: string;
  previousLabel?: string;
  /** El dato de comparación: otra barra detrás, o una marca (un promedio). */
  previousAs?: "bar" | "mark";
  className?: string;
}) {
  const [on, setOn] = useState<number | null>(null);
  const ticks = niceTicks(Math.max(...points.map((p) => Math.max(p.value, p.previous ?? 0)), 0));
  const top = ticks[ticks.length - 1] || 1;
  const pct = (v: number) => `${(Math.max(0, v) / top) * 100}%`;
  const n = points.length;
  const compared = points.some((p) => p.previous != null && p.previous > 0);
  // Los rótulos del eje se ralean para que no se pisen (menos en el celular que en la compu).
  const every = Math.max(1, Math.ceil(n / 12));
  const everyPhone = Math.max(1, Math.ceil(n / 6));
  const at = on === null ? null : points[on];
  return (
    <div className={cx("flex flex-col gap-3", className)}>
      {compared && previousLabel && (
        <ul className="pui-legend">
          <li>
            <i aria-hidden className="size-2.5 rounded-full bg-marca" /> {valueLabel}
          </li>
          <li>
            <i
              aria-hidden
              className={
                previousAs === "bar"
                  ? "size-2.5 rounded-full bg-neutro-fuerte"
                  : "h-0.5 w-4 rounded-full bg-texto-apagado"
              }
            />{" "}
            {previousLabel}
          </li>
        </ul>
      )}
      <div className="flex gap-2">
        <div
          aria-hidden
          className="relative w-14 shrink-0 text-right text-xs text-texto-suave tabular-nums"
        >
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 leading-none whitespace-nowrap"
              style={{ bottom: pct(t) }}
            >
              {t === 0 ? "0" : shortMoney(t)}
            </span>
          ))}
        </div>
        <div className="relative h-48 min-w-0 flex-1" onPointerLeave={() => setOn(null)}>
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className={cx(
                "absolute inset-x-0 border-t",
                t === 0 ? "border-borde-fuerte" : "border-borde",
              )}
              style={{ bottom: pct(t) }}
            />
          ))}
          <div aria-hidden className="absolute inset-0 flex">
            {points.map((p, i) => (
              <div
                key={p.label}
                onPointerEnter={() => setOn(i)}
                onPointerDown={() => setOn(i)}
                className={cx(
                  "relative h-full min-w-0 flex-1 transition-opacity",
                  on !== null && on !== i && "opacity-45",
                )}
              >
                {p.previous != null &&
                  p.previous > 0 &&
                  (previousAs === "bar" ? (
                    <span
                      className="absolute bottom-0 left-1/2 w-[84%] max-w-12 -translate-x-1/2 rounded-t-sm bg-neutro-fuerte"
                      style={{ height: pct(p.previous) }}
                    />
                  ) : null)}
                <span
                  className="absolute bottom-0 left-1/2 w-[52%] max-w-8 -translate-x-1/2 rounded-t-sm bg-marca"
                  style={{ height: pct(p.value) }}
                />
                {previousAs === "mark" && p.previous != null && p.previous > 0 && (
                  <span
                    className="absolute left-1/2 h-0.5 w-[80%] max-w-11 -translate-x-1/2 translate-y-1/2 rounded-full bg-texto-apagado"
                    style={{ bottom: pct(p.previous) }}
                  />
                )}
              </div>
            ))}
          </div>
          {at && on !== null && (
            <div
              role="status"
              className="pui-tooltip absolute bottom-full z-10 mb-1 w-max"
              style={
                {
                  left: `${((on + 0.5) / n) * 100}%`,
                  // Pegado a los bordes, para que no se salga de la tarjeta.
                  transform: `translateX(-${Math.round(((on + 0.5) / n) * 100)}%)`,
                } as CSSProperties
              }
            >
              <span className="block font-semibold">{at.name ?? at.label}</span>
              <span className="block tabular-nums">
                {valueLabel}: {keepMoney(formatMoney(at.value))}
              </span>
              {at.previous != null && previousLabel && (
                <span className="block tabular-nums opacity-80">
                  {previousLabel}: {keepMoney(formatMoney(at.previous))}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="flex pl-16 text-center text-xs text-texto-suave tabular-nums">
        {points.map((p, i) => (
          <span key={p.label} className="relative h-4 min-w-0 flex-1">
            <span
              className={cx(
                "absolute left-1/2 -translate-x-1/2 whitespace-nowrap",
                i % everyPhone !== 0 && "max-sm:hidden",
                i % every !== 0 && "hidden",
              )}
            >
              {p.label}
            </span>
          </span>
        ))}
      </div>
      <ul className="pui-sr" aria-label={label}>
        {points.map((p) => (
          <li key={p.label}>
            {p.name ?? p.label}: {formatMoney(p.value)}
            {p.previous != null && previousLabel
              ? ` (${previousLabel.toLowerCase()} ${formatMoney(p.previous)})`
              : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
