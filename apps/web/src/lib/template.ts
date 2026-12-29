import { IMPORT_TEMPLATES, type ImportKind, templateCsv } from "@mostrador/shared";

/** Baja la plantilla CSV de una importación (encabezado y dos filas de ejemplo). */
export function downloadTemplate(kind: ImportKind) {
  const blob = new Blob([templateCsv(kind)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = IMPORT_TEMPLATES[kind].file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
