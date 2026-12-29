import { IMPORT_LABEL, IMPORT_TEMPLATES, type ImportKind, plural } from "@mostrador/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileDown, Upload } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, api } from "../../data/api";
import { localDb, PULL_TABLES } from "../../data/db";
import { downloadTemplate } from "../../lib/template";
import { syncEngine } from "../../sync";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { TextField } from "../../ui/Field";
import { FileField } from "../../ui/FileField";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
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
    <Card
      title="Importar"
      detail="Bajá la plantilla, completala en Excel (una fila por registro) y subila. Lo que ya existe con el mismo nombre no se duplica."
    >
      <List divided label="Qué importar">
        {(Object.keys(IMPORT_LABEL) as ImportKind[]).map((k) => (
          <li key={k} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <span className="min-w-40 flex-1 font-semibold">{IMPORT_LABEL[k]}</span>
            <span className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={<FileDown />}
                onClick={() => downloadTemplate(k)}
                aria-label={`Plantilla de ${IMPORT_LABEL[k].toLowerCase()}`}
              >
                Plantilla
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<Upload />}
                onClick={() => (k === "products" ? navigate("/productos/importar") : setKind(k))}
                aria-label={`Importar ${IMPORT_LABEL[k].toLowerCase()}`}
              >
                Importar
              </Button>
            </span>
          </li>
        ))}
      </List>
      {kind && <SimpleImport kind={kind} onClose={() => setKind(null)} />}
    </Card>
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
  const what = IMPORT_LABEL[kind].toLowerCase();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [preview, setPreview] = useState<{ summary: Summary; items: Item[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onFile = async (file: File) => {
    setError(null);
    setPreview(null);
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
      toast({ text: `Listo: importamos ${r.summary.new} (${what})` });
      await qc.invalidateQueries();
      void syncEngine().kick();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo importar."),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Importar ${what}`}
      wide
      error={error}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!preview?.summary.new}
            busy={confirm.isPending}
            busyLabel="Importando…"
            onClick={() => confirm.mutate()}
          >
            {preview?.summary.new ? `Importar ${preview.summary.new}` : "Importar"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FileField
          label="Archivo (.csv o .xlsx)"
          inputLabel="Archivo para importar"
          accept=".xlsx,.csv,.txt"
          onFile={(file) => void onFile(file)}
          hint={`Con las columnas de la plantilla: ${IMPORT_TEMPLATES[kind].headers.join(", ")}.`}
        />
        {preview && (
          <>
            <Notice tone={preview.summary.errors ? "warn" : "info"} role="status">
              {plural(preview.summary.new, "nuevo", "nuevos")} ·{" "}
              {plural(preview.summary.existing, "ya estaba", "ya estaban")} ·{" "}
              {preview.summary.errors} con error
            </Notice>
            <List divided label="Filas del archivo">
              {preview.items.map((i) => (
                <Row
                  key={i.line}
                  dense
                  title={i.name || i.error}
                  detail={`Fila ${i.line}${i.name && i.error ? ` · ${i.error}` : ""}`}
                  trailing={
                    <Chip
                      tone={i.action === "error" ? "peligro" : i.action === "new" ? "ok" : "neutro"}
                    >
                      {i.action === "new" ? "Nuevo" : i.action === "exists" ? "Ya estaba" : "Error"}
                    </Chip>
                  }
                />
              ))}
            </List>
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
    <Card
      title="Restablecer negocio"
      detail="Borra productos, ventas, caja, clientes, proveedores y compras de prueba. Quedan los usuarios, los ajustes, las cajas y las categorías. No se puede deshacer."
    >
      {open ? (
        <div className="flex flex-col gap-4 rounded-card bg-peligro-suave p-4">
          <TextField
            label={`Escribí "${businessName}" para confirmar`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              disabled={!ok}
              busy={reset.isPending}
              busyLabel="Borrando…"
              onClick={() => reset.mutate()}
            >
              Borrar todo y empezar de nuevo
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="danger-soft" className="self-start" onClick={() => setOpen(true)}>
          Restablecer negocio
        </Button>
      )}
    </Card>
  );
}
