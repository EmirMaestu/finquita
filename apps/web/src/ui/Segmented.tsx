import { type ReactNode, useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";
import { cx } from "./cx";

export type Option<T extends string> = {
  id: T;
  label: ReactNode;
  /** Tecla que la elige (Vender). */
  hint?: string;
  disabled?: boolean;
};

/** Elegir una entre pocas opciones que se ven todas (peso o plata, hoy o semana). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  fill,
  className,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Ocupa todo el ancho, repartido en partes iguales. */
  fill?: boolean;
  className?: string;
}) {
  return (
    <fieldset aria-label={label} className={cx("pui-seg", fill && "pui-seg--block", className)}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className="pui-seg__item"
        >
          {o.label}
          {o.hint && (
            <span aria-hidden className="hidden text-xs font-medium opacity-70 lg:inline">
              {o.hint}
            </span>
          )}
        </button>
      ))}
    </fieldset>
  );
}

/** Solapas de una misma pantalla. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cx("pui-tabs mb-0", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className="pui-tabs__item"
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Solapas que son rutas (Compras, Reportes). */
export function NavTabs({
  label,
  items,
  className,
}: {
  label: string;
  items: { to: string; label: string; end?: boolean }[];
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // En el celular no entran todas: la que está abierta tiene que quedar a la vista.
  useEffect(() => {
    const nav = ref.current;
    const on = pathname && nav?.querySelector<HTMLElement>("[aria-current='page']");
    if (nav && on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={ref} aria-label={label} className={cx("pui-tabs mb-0", className)} data-print-hide>
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} end={it.end} className="pui-tabs__item">
          {it.label}
        </NavLink>
      ))}
    </nav>
  );
}
