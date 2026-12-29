import { ChevronRight } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "./cx";

/** Lista de filas. `card` la encierra en una tarjeta con líneas; suelta, sin caja. */
export function List({
  label,
  className,
  children,
  card,
  divided,
  as: Tag = "ul",
  ...rest
}: HTMLAttributes<HTMLElement> & {
  label?: string;
  card?: boolean;
  divided?: boolean;
  as?: "ul" | "ol";
}) {
  return (
    <Tag
      aria-label={label}
      className={cx(
        "pui-list",
        card && "pui-list--card",
        divided && "pui-list--divided",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export type RowProps = {
  /** Avatar, ícono o casilla, a la izquierda. */
  leading?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** A la derecha: monto, chip o fecha. */
  trailing?: ReactNode;
  trailingDetail?: ReactNode;
  /** Botones propios de la fila: quedan afuera de lo que se toca para abrirla. */
  actions?: ReactNode;
  onClick?: () => void;
  to?: string;
  selected?: boolean;
  /** Flecha a la derecha: la fila lleva a otra pantalla. */
  chevron?: boolean;
  /** Debajo de la fila, a todo el ancho (un aviso, un campo). */
  below?: ReactNode;
  dense?: boolean;
  className?: string;
  label?: string;
  disabled?: boolean;
};

/** Fila de una lista: qué es a la izquierda, cuánto o cómo está a la derecha. */
export function Row({
  leading,
  title,
  detail,
  trailing,
  trailingDetail,
  actions,
  onClick,
  to,
  selected,
  chevron,
  below,
  dense,
  className,
  label,
  disabled,
}: RowProps) {
  const inner = (
    <>
      {leading && <span className="pui-row__lead">{leading}</span>}
      <span className="pui-row__body">
        <span className="pui-row__title">{title}</span>
        {detail && <span className="pui-row__sub">{detail}</span>}
      </span>
      {(trailing || trailingDetail) && (
        <span className="pui-row__trail pui-row__trail--stack">
          <span className="font-semibold tabular-nums">{trailing}</span>
          {trailingDetail && (
            <span className="pui-text--sm text-texto-suave">{trailingDetail}</span>
          )}
        </span>
      )}
      {chevron && <ChevronRight aria-hidden className="pui-row__chev" />}
    </>
  );
  const shape = cx(
    "pui-row",
    dense && "pui-row--dense",
    Boolean(actions) && "w-auto flex-1 basis-60",
  );
  const main = to ? (
    <Link to={to} aria-label={label} aria-current={selected || undefined} className={shape}>
      {inner}
    </Link>
  ) : onClick ? (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-current={selected || undefined}
      className={cx(shape, "disabled:text-texto-apagado")}
    >
      {inner}
    </button>
  ) : (
    <div className={shape} data-selected={selected || undefined}>
      {inner}
    </div>
  );
  return (
    <li className={className}>
      {actions ? (
        <div className="flex flex-wrap items-center gap-x-2">
          {main}
          <div className="ml-auto flex shrink-0 items-center gap-2 px-3 pb-3 sm:pb-0">
            {actions}
          </div>
        </div>
      ) : (
        main
      )}
      {below}
    </li>
  );
}
