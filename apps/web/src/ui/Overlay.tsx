import {
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cx } from "./cx";

/**
 * Capas abiertas (hojas, cobro, PIN), la última arriba. Esc y Tab son solo de la de arriba: con
 * el PIN abierto encima de un formulario, Esc cierra el PIN y no se lleva lo cargado abajo.
 */
const layers: symbol[] = [];

function useLayer(): () => boolean {
  const id = useRef<symbol | null>(null);
  if (id.current === null) id.current = Symbol("capa");
  useEffect(() => {
    const me = id.current as symbol;
    layers.push(me);
    // Con una ventana abierta, la pantalla de atrás no se desliza (en el iPhone se iba sola).
    document.documentElement.style.overflow = "hidden";
    return () => {
      const i = layers.lastIndexOf(me);
      if (i >= 0) layers.splice(i, 1);
      if (!layers.length) document.documentElement.style.overflow = "";
    };
  }, []);
  return useCallback(() => layers[layers.length - 1] === id.current, []);
}

/**
 * Si esta ventana es la de más arriba: con el PIN encima del cobro, lo que se tipea es para el
 * PIN y no toca el monto de atrás.
 */
export function isFrontDialog(el: Element | null): boolean {
  const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  return !el || !all.length || all[all.length - 1] === el;
}

const FOCUSABLE =
  'a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Tab da la vuelta adentro de la ventana en vez de irse a la pantalla de atrás. */
function keepTabInside(e: KeyboardEvent, box: HTMLElement) {
  const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (x) => x.offsetParent !== null || x === document.activeElement,
  );
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const at = document.activeElement;
  if (!box.contains(at)) {
    e.preventDefault();
    first.focus();
  } else if (e.shiftKey && (at === first || at === box)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}

/** Tapa toda la app, también las ventanas abiertas (bloqueo, sesión vencida): lo de atrás espera. */
export function Cover({ label, children }: { label: string; children: ReactNode }) {
  useLayer();
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-[66] overflow-y-auto bg-fondo"
    >
      {children}
    </div>,
    document.body,
  );
}

type Size = "sm" | "md" | "lg" | "xl";
const SIZE: Record<Size, string> = {
  sm: "pui-modal--sm",
  md: "",
  lg: "pui-modal--lg",
  xl: "pui-modal--xl",
};

export type OverlayProps = Omit<HTMLAttributes<HTMLDivElement>, "aria-label"> & {
  /** Nombre de la ventana para el lector de pantalla (y para los tests). */
  label: string;
  /** Tocar afuera la cierra. Sin esto, afuera no hace nada (cobro, peso, PIN). */
  onDismiss?: () => void;
  /** Esc, si es la ventana de más arriba y nadie usó antes la tecla. */
  onEscape?: () => void;
  size?: Size;
  /** Por encima de otras ventanas (autorización con PIN, confirmaciones). */
  top?: boolean;
  boxRef?: Ref<HTMLDivElement>;
};

/**
 * Ventana sobre la pantalla: oscurece el fondo, deja el foco adentro y al cerrarse lo devuelve a
 * donde estaba. La usan todas las hojas y diálogos.
 */
export function Overlay({
  label,
  onDismiss,
  onEscape,
  size = "md",
  top,
  boxRef,
  className,
  children,
  ...rest
}: OverlayProps) {
  const own = useRef<HTMLDivElement | null>(null);
  const isTop = useLayer();
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  // Se mira al dibujar por primera vez: después, el primer campo de la ventana ya tiene el foco.
  const [before] = useState(() => document.activeElement);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === "Tab" && own.current) keepTabInside(e, own.current);
      if (e.key === "Escape" && !e.defaultPrevented && escapeRef.current) {
        e.preventDefault();
        escapeRef.current();
      }
    };
    window.addEventListener("keydown", h);
    return () => {
      window.removeEventListener("keydown", h);
      // Solo si nadie más tomó el foco (Vender, por ejemplo, lo manda al buscador).
      const at = document.activeElement;
      if ((!at || at === document.body) && before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, [isTop, before]);
  // Va colgada del body: adentro de una ficha fija (sticky) quedaba por debajo del menú.
  // El contenedor arma su propia pila: una ventana abierta encima de otra queda arriba con su velo.
  return createPortal(
    <div className={cx("fixed inset-0", top ? "z-[65]" : "z-50")}>
      {onDismiss ? (
        <button
          type="button"
          aria-label="Cerrar"
          tabIndex={-1}
          onClick={onDismiss}
          className="pui-scrim cursor-default border-0"
        />
      ) : (
        <div aria-hidden className="pui-scrim" />
      )}
      <div
        ref={(el) => {
          own.current = el;
          if (typeof boxRef === "function") boxRef(el);
          else if (boxRef) boxRef.current = el;
        }}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={cx("pui-modal", SIZE[size], className)}
        {...rest}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
