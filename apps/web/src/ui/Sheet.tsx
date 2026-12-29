import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { IconButton } from "./Button";
import { Notice } from "./Notice";
import { Overlay } from "./Overlay";

/**
 * Contenedor para acciones cortas: hoja que sube desde abajo en celular,
 * ventana modal en compu. Esc cierra.
 */
export function Sheet({ open, ...rest }: SheetProps & { open: boolean }) {
  return open ? <OpenSheet {...rest} /> : null;
}

type SheetProps = {
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** El foco queda en la ventana (hay un teclado numérico) y no en el primer campo. */
  focusBox?: boolean;
  /** Error del formulario: se muestra junto al pie, siempre a la vista (sin bajar hasta el final). */
  error?: string | null;
};

function OpenSheet({ onClose, title, children, footer, wide, focusBox, error }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // El foco va al primer campo solo al abrir.
    if (focusBox) {
      ref.current?.focus();
      return;
    }
    const first = ref.current?.querySelector<HTMLElement>(
      "input, select, textarea, button[data-autofocus]",
    );
    (first ?? ref.current)?.focus();
  }, [focusBox]);
  return (
    <Overlay
      label={title}
      onDismiss={onClose}
      onEscape={onClose}
      size={wide ? "lg" : "md"}
      boxRef={ref}
      tabIndex={-1}
      onKeyDown={(e) => {
        // Enter en un campo de una línea hace lo del botón principal del pie (como un
        // formulario), salvo que el campo ya use el Enter o sea un teclado numérico.
        const t = e.target;
        if (
          e.key !== "Enter" ||
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          (t !== ref.current &&
            (!(t instanceof HTMLInputElement) ||
              ["checkbox", "radio", "file", "button"].includes(t.type) ||
              t.closest("[data-keypad]")))
        )
          return;
        // Solo la primaria (nunca "Sí, quitar" ni un secundario).
        const buttons = [
          ...(ref.current?.querySelectorAll<HTMLButtonElement>(
            '[data-sheet-footer] button[data-variant="primary"]',
          ) ?? []),
        ].filter((x) => !x.disabled);
        const main = buttons[buttons.length - 1];
        if (!main) return;
        e.preventDefault();
        main.click();
      }}
    >
      <div className="pui-modal__grip" aria-hidden />
      <div className="pui-modal__head">
        <h2 className="pui-modal__title">{title}</h2>
        <IconButton label="Cerrar" tone="soft" onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </div>
      <div className="pui-modal__body">{children}</div>
      {error && (
        <div className="px-5 pt-2 sm:px-7">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}
      {footer && (
        <div data-sheet-footer className="pui-modal__foot">
          {footer}
        </div>
      )}
    </Overlay>
  );
}
