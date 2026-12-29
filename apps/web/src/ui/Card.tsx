import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

const TONE = {
  plain: "",
  /** Relleno gris papel: algo secundario, sin borde. */
  soft: "pui-card--fog",
  /** Lo que hay que mirar primero (saldo, total a pagar). */
  brand: "pui-card--mist",
  /** Invertida, una sola por pantalla: adentro cambian solos todos los colores. */
  dark: "pui-card--forest",
} as const;

export type CardProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** Título a la vista. Si es texto, también es el nombre de la región. */
  title?: ReactNode;
  /** Nombre de la región cuando no hay título, o cuando es distinto del título. */
  label?: string;
  detail?: ReactNode;
  /** A la derecha del título: un enlace, un chip o un botón chico. */
  action?: ReactNode;
  /** Sin relleno: listas y tablas que llegan al borde. */
  flush?: boolean;
  tone?: keyof typeof TONE;
  as?: "section" | "div" | "aside" | "article";
};

/** Tarjeta plana: agrupa una cosa. La sombra queda para lo que flota. */
export function Card({
  title,
  label,
  detail,
  action,
  flush,
  tone = "plain",
  as: Tag = "section",
  className,
  children,
  ...rest
}: CardProps) {
  const head = title || action;
  return (
    <Tag
      aria-label={label ?? (typeof title === "string" ? title : undefined)}
      className={cx(
        "pui-card flex flex-col",
        TONE[tone],
        flush ? "pui-card--flush" : "gap-4",
        className,
      )}
      {...rest}
    >
      {head && (
        <div
          className={cx(
            "flex min-h-8 items-center justify-between gap-3",
            flush && "px-5 pt-5 pb-3",
          )}
        >
          <div className="min-w-0">
            {title && <h2 className="pui-title pui-title--sm">{title}</h2>}
            {detail && <p className="pui-text pui-text--sm pui-subtle">{detail}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </Tag>
  );
}

/** Rótulo de un grupo dentro de una pantalla o una tarjeta (en minúscula, sin espaciar). */
export function GroupLabel({
  as: Tag = "div",
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & { as?: "div" | "h2" | "h3" | "span" }) {
  return (
    <Tag className={cx("pui-label-group", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Título de un bloque sin caja, con una acción a la derecha. */
export function SectionHead({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="pui-section-head mb-0">
      <h2 className="pui-title pui-title--sm">{title}</h2>
      {action}
    </div>
  );
}
