import { formatMoney, saleNumberLabel } from "@mostrador/shared";
import { useEffect, useRef } from "react";

/** Venta lista: confirmación grande dos segundos; vuelve sola o con cualquier tecla. */
export function SaleDone({
  number,
  totalCents,
  changeCents,
  method,
  ticket,
  onDone,
  ms = 2000,
}: {
  number: number;
  totalCents: number;
  changeCents: number;
  method: string;
  ticket?: string | null;
  /** La tecla que cerró la pantalla (si fue una sola letra o número) sigue hacia la venta nueva. */
  onDone: (key?: string) => void;
  ms?: number;
}) {
  // La venta se vuelve a dibujar mientras sincroniza: eso no reinicia los dos segundos ni deja
  // de escuchar el teclado.
  const close = useRef(onDone);
  close.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => close.current(), ms);
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      close.current(e.key.length === 1 && e.key !== " " ? e.key : undefined);
    };
    const timer = setTimeout(() => window.addEventListener("keydown", k, { once: true }), 150);
    return () => {
      clearTimeout(t);
      clearTimeout(timer);
      window.removeEventListener("keydown", k);
    };
  }, [ms]);
  return (
    <button
      type="button"
      onClick={() => onDone()}
      aria-label="Venta lista"
      className="fixed inset-0 z-[55] flex cursor-pointer flex-col items-center justify-center gap-5 border-0 bg-primario px-6 text-center text-sobre-primario"
    >
      <span className="pui-done bg-sobre-primario text-primario">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
        </svg>
      </span>
      <span className="tnum text-5xl leading-none font-semibold tracking-tight lg:text-8xl">
        {changeCents > 0 ? `Vuelto ${formatMoney(changeCents)}` : "Listo"}
      </span>
      <span className="text-lg lg:text-2xl">
        {saleNumberLabel(number)} · {formatMoney(totalCents)} · {method}
      </span>
      {ticket && <span>{ticket}</span>}
      <span className="mt-8 text-sm">
        <span className="lg:hidden">Tocá para la próxima venta</span>
        <span className="hidden lg:inline">Cualquier tecla para la próxima venta</span>
      </span>
    </button>
  );
}
