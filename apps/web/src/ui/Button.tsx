import { Lock } from "lucide-react";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  useRef,
} from "react";
import { cx } from "./cx";

/**
 * `primary` hay una sola por pantalla. `outline` la acompaña al lado (Cancelar, Volver);
 * `secondary` va suelto, en filas y tarjetas; `ghost` es la que menos pesa.
 */
export type ButtonVariant =
  | "primary"
  | "outline"
  | "secondary"
  | "neutral"
  | "ghost"
  | "danger"
  | "danger-soft";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "pui-btn--primary",
  outline: "pui-btn--outline",
  secondary: "pui-btn--secondary",
  neutral: "pui-btn--neutral",
  ghost: "pui-btn--ghost",
  danger: "pui-btn--danger",
  "danger-soft": "pui-btn--danger-soft",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "pui-btn--sm",
  md: "",
  lg: "pui-btn--lg",
  xl: "pui-btn--xl",
};

/** Las clases del botón, para lo que es un enlace y se ve como botón. */
export function buttonClass({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cx("pui-btn", VARIANT[variant], SIZE[size], className);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Acción que pide PIN: se muestra con candado, no se esconde. */
  locked?: boolean;
  icon?: ReactNode;
  /** Permite clics seguidos (por defecto, un doble clic cuenta una sola vez). */
  repeatable?: boolean;
  /** Está trabajando: se deshabilita y lo dice ("Guardando…"). */
  busy?: boolean;
  /** Texto mientras trabaja (si no, el texto del botón con puntos suspensivos). */
  busyLabel?: string;
};

/** Dos clics en menos de este tiempo son uno (el dedo nervioso o el doble clic). */
const DOUBLE_CLICK_MS = 500;

/** Botón del sistema de diseño: una acción principal por pantalla. */
export function Button({
  variant = "primary",
  size = "md",
  locked,
  icon,
  className,
  children,
  disabled,
  type = "button",
  repeatable,
  busy,
  busyLabel,
  onClick,
  ...rest
}: ButtonProps) {
  const last = useRef(0);
  const pending = useRef<Promise<unknown> | null>(null);
  // Un gesto, una operación: el segundo clic del doble clic no vuelve a disparar la acción,
  // y si el manejador devuelve una promesa, tampoco se dispara hasta que termine.
  const guarded = (e: MouseEvent<HTMLButtonElement>) => {
    if (!onClick) return;
    const now = Date.now();
    if (!repeatable && (pending.current || now - last.current < DOUBLE_CLICK_MS)) {
      e.preventDefault();
      return;
    }
    last.current = now;
    const r = (onClick as (ev: MouseEvent<HTMLButtonElement>) => unknown)(e);
    if (r instanceof Promise) {
      pending.current = r;
      r.finally(() => {
        pending.current = null;
      });
    }
  };
  return (
    <button
      type={type}
      data-variant={variant}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={guarded}
      className={buttonClass({ variant, size, className })}
      {...rest}
    >
      {locked && <Lock size={16} aria-label="Pide PIN" />}
      {busy && (
        <span
          aria-hidden
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {icon}
      {busy ? (busyLabel ?? <>{children}…</>) : children}
    </button>
  );
}

/** Un enlace hacia afuera (WhatsApp, una planilla) que se ve como botón. */
export function LinkButton({
  variant,
  size,
  icon,
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}) {
  return (
    <a className={buttonClass({ variant, size, className })} {...rest}>
      {icon}
      {children}
    </a>
  );
}

/** Botón redondo con solo un ícono: el nombre va en `label`. */
export function IconButton({
  label,
  children,
  className,
  tone = "plain",
  size = "md",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  /** `soft` lleva fondo (volver, cerrar); `plain`, solo al pasar por arriba. */
  tone?: "plain" | "soft" | "accent" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "pui-iconbtn",
        size === "sm" && "pui-iconbtn--sm",
        size === "lg" && "pui-iconbtn--lg",
        tone === "soft" && "pui-iconbtn--neutral",
        tone === "accent" && "pui-iconbtn--accent",
        tone === "danger" && "hover:bg-peligro-suave hover:text-peligro",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
