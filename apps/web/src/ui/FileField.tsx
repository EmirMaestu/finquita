import { FileSpreadsheet } from "lucide-react";
import { type ReactNode, useState } from "react";

/** Elegir o soltar un archivo. Muestra el nombre del que quedó elegido. */
export function FileField({
  label,
  inputLabel,
  accept,
  hint,
  onFile,
}: {
  label: string;
  /** Nombre del campo, si es distinto del rótulo. */
  inputLabel?: string;
  accept: string;
  hint?: ReactNode;
  onFile: (f: File) => void;
}) {
  const [name, setName] = useState("");
  const [over, setOver] = useState(false);
  const pick = (f: File | undefined) => {
    if (!f) return;
    setName(f.name);
    onFile(f);
  };
  return (
    <div className="pui-field">
      <span className="pui-field__label">{label}</span>
      {/* biome-ignore lint/a11y/noLabelWithoutControl: el control es el input de adentro. */}
      <label
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files[0]);
        }}
        className="flex min-h-13 cursor-pointer items-center gap-3 rounded-ui border border-dashed border-borde-fuerte px-4 py-2 focus-within:border-solid focus-within:border-marca focus-within:outline-2 focus-within:outline-marca hover:bg-paso data-over:border-marca data-over:bg-marca-suave"
      >
        <FileSpreadsheet size={22} aria-hidden className="shrink-0 text-marca" />
        <span className="min-w-0 flex-1 truncate">
          {name || <span className="text-texto-suave">Elegí un archivo o soltalo acá</span>}
        </span>
        <span aria-hidden className="pui-link text-sm">
          {name ? "Cambiar" : "Buscar"}
        </span>
        <input
          type="file"
          accept={accept}
          aria-label={inputLabel ?? label}
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>
      {hint && <span className="pui-field__hint">{hint}</span>}
    </div>
  );
}
