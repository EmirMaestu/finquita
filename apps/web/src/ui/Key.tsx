import { cx } from "./cx";

/** Pista de tecla: se ve solo en la compu (en el celular no hay teclado). */
export function Key({ children, className }: { children: string; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cx(
        // Toma el color de donde está: adentro de un botón lima, bosque; en una lista, gris.
        "pui-kbd hidden border-current/30 bg-transparent text-current lg:inline-flex",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
