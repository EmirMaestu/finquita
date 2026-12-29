import {
  type ColumnMapping,
  formatMoney,
  formatQty,
  guessMapping,
  IMPORT_FIELDS,
  type ImportField,
  parseCsv,
  plural,
  readXlsx,
} from "@mostrador/shared";
import { useMutation } from "@tanstack/react-query";
import { Check, FileDown } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { downloadTemplate } from "../../lib/template";
import { useSyncStatus } from "../../sync/status";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { Toggle } from "../../ui/Field";
import { FileField } from "../../ui/FileField";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, OfflineBanner } from "../../ui/States";
import { Steps } from "../../ui/Steps";

type Item = {
  line: number;
  action: "new" | "update" | "unchanged" | "error";
  name: string;
  errors: string[];
  priceCents?: number | null;
  costCents?: number | null;
  stock?: number | null;
  unit?: "unit" | "kg";
  warnings?: string[];
  changes?: Record<string, [unknown, unknown]>;
};
type Preview = {
  summary: { new: number; updated: number; unchanged: number; errors: number };
  items: Item[];
};

const STEPS = ["Subir archivo", "Relacionar columnas", "Vista previa", "Confirmar"];

/** Lee un .xlsx o .csv a filas de texto. */
export async function readSheetFile(file: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer());
  if (/\.(csv|txt)$/i.test(file.name)) return parseCsv(await file.text());
  throw new Error(
    "Subí un archivo .xlsx o .csv. Si es .xls viejo, guardalo como .xlsx desde Excel.",
  );
}

function describeChange(field: string, [a, b]: [unknown, unknown]) {
  const label: Record<string, string> = {
    priceCents: "Precio",
    costCents: "Costo",
    minStock: "Mínimo",
    name: "Nombre",
  };
  const fmt = (v: unknown) =>
    typeof v === "number" && field.endsWith("Cents") ? formatMoney(v) : v == null ? "—" : String(v);
  return `${label[field] ?? field}: ${fmt(a)} → ${fmt(b)}`;
}

/** Importar desde Excel: subir archivo → relacionar columnas → vista previa → confirmar. */
export function ImportPage() {
  const navigate = useNavigate();
  const can = useCan("change_prices");
  const { online } = useSyncStatus();
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [updatePrices, setUpdatePrices] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Item["action"]>("new");

  const body = () => ({ rows, mapping, updatePrices });
  const preview = useMutation({
    mutationFn: () => api<Preview>("/api/import/products/preview", { body: body() }),
    onSuccess: (p) => {
      setStep(2);
      setTab(p.summary.new ? "new" : p.summary.updated ? "update" : "error");
    },
    onError: (e) =>
      setError(e instanceof ApiError ? e.message : "No se pudo armar la vista previa."),
  });
  const confirm = useMutation({
    mutationFn: () =>
      api<{ summary: Preview["summary"] }>("/api/import/products/confirm", { body: body() }),
    onSuccess: () => setStep(3),
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo importar."),
  });

  if (!can) return <NoPermissionFor perm="change_prices" />;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const r = await readSheetFile(file);
      if (r.length < 2) throw new Error("El archivo no tiene filas para importar.");
      setRows(r);
      setFileName(file.name);
      setMapping(guessMapping(r[0] ?? []));
      setStep(1);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const headers = rows[0] ?? [];
  const recognized = Object.keys(mapping).length;
  const items = preview.data?.items.filter((i) => i.action === tab) ?? [];
  const renamed = preview.data?.items.filter((i) => i.changes?.name).length ?? 0;

  const willImport = preview.data ? preview.data.summary.new + preview.data.summary.updated : 0;
  const imported = confirm.data ? confirm.data.summary.new + confirm.data.summary.updated : 0;

  return (
    <Page width={step === 0 || step === 3 ? "list" : "full"}>
      <PageHeader
        title="Importar productos"
        detail={fileName || "Desde un Excel o un CSV, en cuatro pasos"}
        back={{ label: "Volver a Productos", to: "/productos" }}
        actions={
          step === 0 && (
            <Button
              variant="secondary"
              icon={<FileDown aria-hidden />}
              onClick={() => downloadTemplate("products")}
            >
              Plantilla
            </Button>
          )
        }
      />
      <Steps steps={STEPS} current={step} />
      {!online && (
        <OfflineBanner>
          Importar necesita internet. Cuando vuelva la conexión, seguí desde acá.
        </OfflineBanner>
      )}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}

      {step === 0 && (
        <Card label="Subir archivo" className="gap-5">
          <FileField
            label="Elegí tu Excel o CSV"
            inputLabel="Archivo para importar"
            accept=".xlsx,.csv,.txt"
            hint="Una fila por producto, con encabezados: nombre, código, costo, precio, categoría, stock…"
            onFile={(file) => void onFile(file)}
          />
          <p className="m-0 text-sm text-texto-suave">
            Si arrancás de cero, bajá la plantilla: ya trae las columnas con ejemplos.
          </p>
        </Card>
      )}

      {step === 1 && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card
            label="Relacionar columnas"
            title="Decinos qué es cada columna"
            detail={`Reconocimos ${plural(recognized, "columna", "columnas")} por el encabezado: revisá el resto y seguí.`}
          >
            <div className="flex flex-col">
              {(Object.keys(IMPORT_FIELDS) as ImportField[]).map((f) => (
                <label
                  key={f}
                  className="grid min-h-16 grid-cols-2 items-center gap-3 border-t border-borde py-2"
                >
                  <span className="font-medium">
                    {IMPORT_FIELDS[f]}
                    {(f === "name" || f === "price") && mapping[f] === undefined && (
                      <span className="block text-sm font-normal text-peligro">Hace falta</span>
                    )}
                  </span>
                  <select
                    aria-label={IMPORT_FIELDS[f]}
                    value={mapping[f] ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setMapping((m) => {
                        const next = { ...m };
                        if (v === "") delete next[f];
                        else next[f] = Number(v);
                        return next;
                      });
                    }}
                    className="pui-input pui-select"
                  >
                    <option value="">No importar</option>
                    {headers.map((h, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: las columnas del archivo son posiciones
                      <option key={i} value={i}>
                        {h || `Columna ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <Toggle
              label="Actualizar precios de los que ya existen"
              hint="Si lo apagás, a los que ya existen solo se les actualiza costo y mínimo."
              checked={updatePrices}
              onChange={setUpdatePrices}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep(0)}>
                Atrás
              </Button>
              <Button
                onClick={() => {
                  setError(null);
                  preview.mutate();
                }}
                busy={preview.isPending}
                busyLabel="Revisando…"
                disabled={!online || mapping.name === undefined || mapping.price === undefined}
              >
                Ver vista previa
              </Button>
            </div>
          </Card>
          <Card
            as="aside"
            tone="soft"
            label="Primeras filas"
            title="Primeras filas del archivo"
            detail={`${plural(rows.length - 1, "fila", "filas")} · ${plural(headers.length, "columna", "columnas")}`}
          >
            <div className="flex flex-col gap-2 text-sm">
              {rows.slice(1, 4).map((r, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: filas de muestra
                <div key={i} className="truncate rounded-ui bg-superficie px-3 py-2">
                  {r.filter(Boolean).join(" · ")}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {step === 2 && preview.data && (
        <Card
          label="Vista previa"
          title="Esto va a pasar"
          detail="Los errores se muestran con su fila y no frenan al resto."
        >
          <div className="pui-chips">
            {(
              [
                ["new", "Nuevos", preview.data.summary.new],
                ["update", "Actualizados", preview.data.summary.updated],
                ["unchanged", "Sin cambios", preview.data.summary.unchanged],
                ["error", "Con error", preview.data.summary.errors],
              ] as const
            ).map(([id, label, count]) => (
              <FilterChip key={id} active={tab === id} count={count} onClick={() => setTab(id)}>
                {label}
              </FilterChip>
            ))}
          </div>
          {renamed > 0 && (
            <Notice tone="warn">
              {renamed === 1
                ? "1 producto cambia de nombre: miralo en Actualizados."
                : `${renamed} productos cambian de nombre: miralos en Actualizados.`}
            </Notice>
          )}
          <ul className="m-0 max-h-[50vh] list-none overflow-y-auto p-0">
            {items.map((i) => (
              <li key={i.line} className="flex flex-col gap-0.5 border-t border-borde py-3">
                <span className="font-medium">
                  <span className="font-normal text-texto-suave">Fila {i.line} · </span>
                  {i.name
                    ? i.name.length > 80
                      ? `${i.name.slice(0, 80)}…`
                      : i.name
                    : "(sin nombre)"}
                </span>
                {i.action === "new" && (
                  <span className="text-sm text-texto-suave">
                    {i.priceCents != null ? `Precio ${formatMoney(i.priceCents)}` : "Sin precio"}
                    {i.costCents != null ? ` · costo ${formatMoney(i.costCents)}` : ""}
                    {i.stock != null
                      ? ` · stock ${formatQty(i.stock, i.unit === "kg" ? "kg" : "unit")}`
                      : ""}
                    {i.unit === "kg" ? " · por kilo" : " · por unidad"}
                  </span>
                )}
                {i.errors.map((e) => (
                  <span key={e} className="text-sm text-peligro">
                    {e}
                  </span>
                ))}
                {Object.entries(i.changes ?? {}).map(([f, ch]) => (
                  <span key={f} className="text-sm text-texto-suave">
                    {describeChange(f, ch)}
                  </span>
                ))}
                {i.warnings?.map((w) => (
                  <span key={w} className="text-sm text-alerta">
                    {w}
                  </span>
                ))}
              </li>
            ))}
            {!items.length && (
              <li className="border-t border-borde py-6 text-center text-texto-suave">
                Nada en este grupo.
              </li>
            )}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              Atrás
            </Button>
            <Button
              onClick={() => confirm.mutate()}
              busy={confirm.isPending}
              busyLabel="Importando…"
              disabled={!online || willImport === 0}
            >
              Importar {plural(willImport, "producto", "productos")}
            </Button>
          </div>
        </Card>
      )}

      {step === 3 && confirm.data && (
        <Card label="Listo">
          <EmptyState
            icon={<Check />}
            title={
              imported === 1
                ? "Listo: se importó 1 producto"
                : `Listo: se importaron ${imported} productos`
            }
            body={`${plural(confirm.data.summary.new, "nuevo", "nuevos")} y ${plural(confirm.data.summary.updated, "actualizado", "actualizados")}.${
              confirm.data.summary.errors
                ? ` ${confirm.data.summary.errors === 1 ? "1 fila con error quedó" : `${confirm.data.summary.errors} filas con error quedaron`} afuera.`
                : ""
            }`}
            action={<Button onClick={() => navigate("/productos")}>Ver productos</Button>}
          />
        </Card>
      )}
    </Page>
  );
}
