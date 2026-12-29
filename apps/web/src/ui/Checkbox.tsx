import { type ReactNode, useId } from "react";

/** Casilla de selección (nativa, con el estilo del kit). */
export function Checkbox({
  checked,
  indeterminate,
  onChange,
  label,
  showLabel,
  detail,
  trailing,
  disabled,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** Muestra el texto al lado de la casilla (si no, queda solo para el lector de pantalla). */
  showLabel?: boolean;
  /** Aclaración debajo del texto. */
  detail?: ReactNode;
  /** Al final de la línea (la tecla que la tilda). */
  trailing?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  const box = (
    <input
      id={id}
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      ref={(el) => {
        if (el) el.indeterminate = Boolean(indeterminate);
      }}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.checked)}
      className="pui-check"
    />
  );
  // Sin texto, la zona tocable igual mide 44 px (la casilla sola, 22 px, no se acierta con el
  // pulgar); el margen negativo la deja en el mismo lugar.
  if (!showLabel)
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: el teclado va al input de adentro; el clic no debe abrir la fila.
      <label
        htmlFor={id}
        onClick={(e) => e.stopPropagation()}
        className="-m-[11px] inline-flex cursor-pointer p-[11px]"
      >
        {box}
      </label>
    );
  return (
    <label htmlFor={id} className="pui-choice min-h-11 py-2.5">
      {box}
      <span className="pui-choice__body">
        {label}
        {detail && <span className="pui-choice__hint">{detail}</span>}
      </span>
      {trailing}
    </label>
  );
}
