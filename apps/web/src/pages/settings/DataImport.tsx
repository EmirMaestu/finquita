import { IMPORT_LABEL, IMPORT_TEMPLATES, type ImportKind } from "@mostrador/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileDown, Upload } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, api } from "../../data/api";
import { localDb, PULL_TABLES } from "../../data/db";
import { downloadTemplate } from "../../lib/template";
import { syncEngine } from "../../sync";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/toast";
import { readSheetFile } from "../products/ImportPage";

type Summary = { new: number; existing: number; errors: number };
type Item = { line: number; name: string; action: "new" | "exists" | "error"; error?: string };

/** Ajustes > Datos > Importar: cada importación con su plantilla. */
export function ImportCard() {
  const navigate = useNavigate();
  const [kind, setKind] = useState<Exclude<ImportKind, "products"> | null>(null);
  return (
    <section
      aria-label="Importar"
      className="flex flex-col gap-3 rounded-card border border-borde bg-superficie p-4"
    >
      <h3 className="m-0 text-base font-semibold">Importar</h3>
      <p className="m-0 text-sm text-texto-suave">
        Bajá la plantilla, completala en Excel (una fila por registro) y subila. Lo que ya existe
        con el mismo nombre no se duplica.
      </p>
      {(Object.keys(IMPORT_LABEL) as ImportKind[]).map((k) => (
        <div key={k} className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <span className="flex-1 font-semibold">{IMPORT_LABEL[k]}</span>
          <Button
            variant="secondary"
            icon={<FileDown size={18} />}
            onClick={() => downloadTemplate(k)}
            aria-label={`Plantilla de ${IMPORT_LABEL[k].toLowerCase()}`}
          >
            Plantilla
          </Button>
          <Button
            variant="secondary"
            icon={<Upload size={18} />}
            onClick={() => (k === "products" ? navigate("/productos/importar") : setKind(k))}
            aria-label={`Importar ${IMPORT_LABEL[k].toLowerCase()}`}
          >
            Importar
          </Button>
        </div>
      ))}
      {kind && <SimpleImport kind={kind} onClose={() => setKind(null)} />}
    </section>
  );
}

function SimpleImport({
  kind,
  onClose,
}: {
  kind: Exclude<ImportKind, "products">;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [preview, setPreview] = useState<{ summary: Summary; items: Item[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const r = await readSheetFile(file);
      setRows(r);
      setPreview(await api(`/api/import/${kind}/preview`, { body: { rows: r } }));
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "No se pudo leer.");
    }
  };
  const confirm = useMutation({
    mutationFn: () => api<{ summary: Summary }>(`/api/import/${kind}/confirm`, { body: { rows } }),
    onSuccess: async (r) => {
      toast({ text: `Listo: ${r.summary.new} ${IMPORT_LABEL[kind].toLowerCase()} nuevos` });
      await qc.invalidateQueries();
      void syncEngine().kick();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo importar."),
  });
  return (
    <Sheet open onClose={onClose} title={`Importar ${IMPORT_LABEL[kind].toLowerCase()}`} wide>
      <div className="flex flex-col gap-3">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-borde px-6 py-8 text-center hover:border-primario">
          <Upload size={28} className="text-primario" aria-hidden />
          <span className="font-semibold">Elegí el archivo (.csv o .xlsx)</span>
          <span className="text-sm text-texto-suave">
            Con las columnas de la plantilla: {IMPORT_TEMPLATES[kind].headers.join(", ")}.
          </span>
          <input
            type="file"
            accept=".xlsx,.csv,.txt"
            aria-label="Archivo para importar"
            className="sr-only"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        {error && (
          <div role="alert" className="text-sm font-semibold text-peligro">
            {error}
          </div>
        )}
        {preview && (
          <>
            <div role="status" className="text-sm">
              {preview.summary.new} nuevos · {preview.summary.existing} ya estaban ·{" "}
              {preview.summary.errors} con error
            </div>
            <ul className="m-0 max-h-72 list-none overflow-y-auto p-0 text-sm">
              {preview.items.map((i) => (
                <li key={i.line} className="flex gap-3 border-b border-borde py-1.5">
                  <span className="w-12 text-texto-suave">Fila {i.line}</span>
                  <span className="flex-1">{i.name || i.error}</span>
                  <span
                    className={
                      i.action === "error"
                        ? "text-peligro"
                        : i.action === "new"
                          ? "text-exito"
                          : "text-texto-suave"
                    }
                  >
                    {i.action === "new" ? "Nuevo" : i.action === "exists" ? "Ya estaba" : "Error"}
                  </span>
                </li>
              ))}
            </ul>
            <Button
              disabled={!preview.summary.new || confirm.isPending}
              onClick={() => confirm.mutate()}
            >
              Importar {preview.summary.new}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Vacía la copia local del dispositivo (después de restablecer el negocio). */
export async function clearLocalData() {
  const db = localDb();
  const tables = [
    ...PULL_TABLES.map((t) => db[t]),
    db.sales,
    db.deltas,
    db.cashMoves,
    db.queue,
    db.rejected,
    db.files,
  ];
  await db.transaction("rw", [...tables, db.meta], async () => {
    for (const t of tables) await t.clear();
    await db.meta.delete("sync.cursor");
  });
}

/**
 * Restablecer negocio (spec-cambios C2): borra productos, ventas, clientes y compras de
 * prueba, sin tocar usuarios ni ajustes. Solo el dueño, escribiendo el nombre del negocio.
 */
export function ResetCard({ businessName }: { businessName: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const reset = useMutation({
    mutationFn: () => api<{ at: string }>("/api/business/reset", { body: { confirm: text } }),
    onSuccess: async (r) => {
      await clearLocalData();
      await localDb().setMeta("reset.seen", r.at);
      toast({ text: "Listo: el negocio quedó vacío para empezar de verdad" });
      setTimeout(() => window.location.assign("/inicio"), 800);
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo restablecer.", tone: "error" }),
  });
  const ok = text.trim().toLowerCase() === businessName.trim().toLowerCase();
  return (
    <section
      aria-label="Restablecer negocio"
      className="flex flex-col gap-3 rounded-card border border-peligro bg-superficie p-4"
    >
      <h3 className="m-0 text-base font-semibold text-peligro">Restablecer negocio</h3>
      <p className="m-0 text-sm text-texto-suave">
        Borra productos, ventas, caja, clientes, proveedores y compras de prueba. Quedan los
        usuarios, los ajustes, las cajas y las categorías. No se puede deshacer.
      </p>
      {open ? (
        <>
          <TextField
            label={`Escribí "${businessName}" para confirmar`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
          />
          <div className="flex gap-2">
            <Button
              variant="danger"
              disabled={!ok || reset.isPending}
              onClick={() => reset.mutate()}
            >
              Borrar todo y empezar de nuevo
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </>
      ) : (
        <Button variant="danger" className="self-start" onClick={() => setOpen(true)}>
          Restablecer negocio
        </Button>
      )}
    </section>
  );
}
