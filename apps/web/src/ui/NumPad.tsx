import { Delete } from "lucide-react";
import { useEffect, useRef } from "react";
import { cx } from "./cx";
import { isFrontDialog } from "./Overlay";

/** Teclado numérico: efectivo, peso, cantidad y PIN. Teclas de 60 en celular, 52 en compu. */
export function NumPad({
  onKey,
  decimal = false,
  className,
  big,
  keyboard = true,
}: {
  onKey: (k: string) => void;
  /** Muestra la coma decimal. */
  decimal?: boolean;
  className?: string;
  big?: boolean;
  /** Escucha el teclado físico. */
  keyboard?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!keyboard) return;
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const own = root.current?.closest('[role="dialog"]') ?? null;
      if (own && !isFrontDialog(own)) return;
      // Ctrl+número es un atajo (efectivo rápido), no un dígito.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) onKey(e.key);
      else if (e.key === "Backspace") onKey("back");
      else if (decimal && (e.key === "," || e.key === ".")) onKey(",");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onKey, decimal, keyboard]);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimal ? "," : "", "0", "back"];
  return (
    <div ref={root} className={cx("pui-pad", className)}>
      {keys.map((k) =>
        k === "" ? (
          <span key="vacío" />
        ) : (
          <button
            key={k}
            type="button"
            aria-label={k === "back" ? "Borrar" : k}
            onClick={() => onKey(k)}
            className={cx("pui-pad__key", !big && "lg:min-h-13")}
          >
            {k === "back" ? <Delete aria-hidden /> : k}
          </button>
        ),
      )}
    </div>
  );
}
