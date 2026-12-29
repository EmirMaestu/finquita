import type { CSSProperties } from "react";
import { cx } from "./cx";

/** Avance de algo que se cuenta (pasos hechos, productos recibidos). */
export function Progress({
  value,
  max,
  label,
  className,
}: {
  value: number;
  max: number;
  /** Nombre para el lector de pantalla; sin nombre es decorativo (el número está al lado). */
  label?: string;
  className?: string;
}) {
  const bar = value > 0 && <i />;
  const style = { "--p": `${Math.min(100, (value / Math.max(1, max)) * 100)}%` } as CSSProperties;
  if (!label)
    return (
      <div aria-hidden className={cx("pui-progress", className)} style={style}>
        {bar}
      </div>
    );
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cx("pui-progress", className)}
      style={style}
    >
      {bar}
    </div>
  );
}
