import type { ReactNode } from "react";
import { cx } from "./cx";

/** Un número del día o del período: rótulo, cifra y una línea de contexto. */
export function Stat({
  label,
  value,
  detail,
  tone,
  forest,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "peligro" | "exito";
  /** El número principal de la pantalla (uno solo): tarjeta invertida. */
  forest?: boolean;
  className?: string;
}) {
  return (
    <section aria-label={label} className={cx("pui-stat", forest && "pui-stat--forest", className)}>
      <span className="pui-stat__label">{label}</span>
      <span
        className={cx(
          "pui-stat__value",
          tone === "peligro" && "text-peligro",
          tone === "exito" && "text-exito",
        )}
      >
        {value}
      </span>
      {detail && <span className="pui-stat__foot">{detail}</span>}
    </section>
  );
}

/** Los indicadores se acomodan solos: de a dos en el celular, en fila en la compu. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("pui-stats", className)}>{children}</div>;
}
