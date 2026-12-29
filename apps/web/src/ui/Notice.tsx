import { CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export type NoticeTone = "info" | "warn" | "error" | "ok" | "neutral";

const TONE: Record<NoticeTone, [string, LucideIcon]> = {
  info: ["bg-info-suave text-info", Info],
  warn: ["bg-alerta-suave text-alerta", TriangleAlert],
  error: ["bg-peligro-suave text-peligro", CircleAlert],
  ok: ["bg-exito-suave text-exito", CircleCheck],
  neutral: ["bg-neutro text-texto-suave", Info],
};

/** Aviso dentro de la pantalla: ícono, texto y, si hace falta, qué hacer. */
export function Notice({
  tone = "info",
  icon,
  title,
  action,
  children,
  className,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  tone?: NoticeTone;
  /** Otro ícono, o `false` para no mostrar ninguno. */
  icon?: LucideIcon | false;
  title?: ReactNode;
  action?: ReactNode;
}) {
  const [cls, Own] = TONE[tone];
  const Icon = icon === false ? null : (icon ?? Own);
  return (
    <div
      className={cx(
        "pui-alert",
        cls,
        Boolean(action) && "flex-wrap items-center sm:flex-nowrap",
        className,
      )}
      {...rest}
    >
      {Icon && <Icon aria-hidden className={cx(Boolean(action) && "self-start")} />}
      <div className={cx("pui-alert__body", Boolean(action) && "basis-56")}>
        {title && <span className="pui-alert__title">{title}</span>}
        {children}
      </div>
      {action && <div className="pui-alert__end">{action}</div>}
    </div>
  );
}

/** La acción de un aviso ("Reintentar", "Entendido"): toma el color del aviso. */
export function NoticeAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="pui-btn pui-btn--ghost pui-btn--sm">
      {children}
    </button>
  );
}
