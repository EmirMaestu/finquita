import { type BulkRow, formatMoney, formatPercent, parseDecimal, plural } from "@mostrador/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { fetchCategories } from "../../data/products";
import { useSyncStatus } from "../../sync/status";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { SelectField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, OfflineBanner } from "../../ui/States";
import { Steps } from "../../ui/Steps";

import { CategoryOptions } from "./CategoryOptions";

type Mode = "price_pct" | "cost_pct" | "recalc";
type Preview = {
  rows: BulkRow[];
  summary: { changed: number; skipped: number; avgChangeBp: number };
};

const ROUNDINGS = [
  [1000, "$ 10"],
  [5000, "$ 50"],
  [10000, "$ 100"],
] as const;

/** Cambio masivo: filtrar → ajuste → redondeo → vista previa → confirmar → etiquetas. */
export function BulkPricePage() {
  const can = useCan("change_prices");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ids = params.get("ids")?.split(",").filter(Boolean);
  const { online } = useSyncStatus();
  const cats = useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  const suppliers = useQuery({
    queryKey: ["suppliers-light"],
    queryFn: () => api<{ id: string; name: string }[]>("/api/suppliers?light=1").catch(() => []),
  });
  const [categoryId, setCategoryId] = useState("");
  const [supplierId, setSupplierId] = useState(params.get("proveedor") ?? "");
  const [mode, setMode] = useState<Mode>("price_pct");
  const [pct, setPct] = useState("7");
  const [rounding, setRounding] = useState<number>(5000);
  const [error, setError] = useState<string | null>(null);
  const body = () => ({
    ...(ids?.length ? { ids } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(supplierId ? { supplierId } : {}),
    mode,
    percentBp: Math.round((parseDecimal(pct) ?? 0) * 100),
    roundingCents: rounding,
  });
  const preview = useMutation({
    mutationFn: () => api<Preview>("/api/prices/preview", { body: body() }),
    onError: (e) =>
      setError(e instanceof ApiError ? e.message : "No se pudo armar la vista previa."),
  });
  const apply = useMutation({
    mutationFn: () => api<{ changedIds: string[] }>("/api/prices/apply", { body: body() }),
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo aplicar."),
  });
  if (!can) return <NoPermissionFor perm="change_prices" />;
  const step = apply.data ? 3 : preview.data ? 1 : 0;

  return (
    <Page>
      <PageHeader
        title="Cambio masivo de precios"
        back={{ label: "Volver a Productos", to: "/productos" }}
      />
      <Steps steps={["Elegir", "Vista previa", "Confirmar", "Etiquetas"]} current={step} />
      {!online && <OfflineBanner>El cambio masivo necesita internet.</OfflineBanner>}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {!apply.data && !preview.data && (
        <Card
          label="Qué productos y cuánto"
          title="Qué productos y cuánto"
          detail={
            ids?.length
              ? `${plural(ids.length, "producto elegido", "productos elegidos")} en la lista`
              : undefined
          }
          className="gap-6"
        >
          {!ids?.length && (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Categoría"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Todas</option>
                <CategoryOptions categories={cats.data} />
              </SelectField>
              <SelectField
                label="Proveedor"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                <option value="">Todos</option>
                {(suppliers.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          <fieldset className="pui-field m-0 border-0 p-0">
            <legend className="pui-field__label mb-2">Qué cambia</legend>
            <div className="pui-chips">
              <FilterChip active={mode === "price_pct"} onClick={() => setMode("price_pct")}>
                % al precio
              </FilterChip>
              <FilterChip active={mode === "cost_pct"} onClick={() => setMode("cost_pct")}>
                % al costo
              </FilterChip>
              <FilterChip active={mode === "recalc"} onClick={() => setMode("recalc")}>
                Recalcular desde el costo
              </FilterChip>
            </div>
          </fieldset>
          <div className="grid items-start gap-6 sm:grid-cols-2">
            {mode !== "recalc" && (
              <TextField
                label="Porcentaje"
                inputMode="decimal"
                value={pct}
                onChange={(e) => setPct(e.target.value)}
                hint="Con signo menos baja: −5"
              />
            )}
            <fieldset className="pui-field m-0 border-0 p-0">
              <legend className="pui-field__label mb-2">Redondeo</legend>
              <div className="pui-chips">
                {ROUNDINGS.map(([v, label]) => (
                  <FilterChip key={v} active={rounding === v} onClick={() => setRounding(v)}>
                    {label}
                  </FilterChip>
                ))}
              </div>
            </fieldset>
          </div>
          <Button
            className="sm:self-start"
            onClick={() => {
              setError(null);
              preview.mutate();
            }}
            disabled={!online}
            busy={preview.isPending}
            busyLabel="Calculando…"
          >
            Ver vista previa
          </Button>
        </Card>
      )}

      {preview.data && !apply.data && (
        <Card
          label="Vista previa"
          title={
            preview.data.summary.changed === 1
              ? "1 precio cambia"
              : `${preview.data.summary.changed} precios cambian`
          }
          detail={
            <>
              En promedio{" "}
              {formatPercent(preview.data.summary.avgChangeBp, { sign: true, decimals: 1 })}
              {preview.data.summary.skipped > 0 &&
                `. ${preview.data.summary.skipped} ${preview.data.summary.skipped === 1 ? "queda" : "quedan"} afuera (precio fijo o sin costo)`}
            </>
          }
          flush
        >
          <div className="pui-table-wrap border-t border-borde">
            <table className="pui-table pui-table--cards">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="is-num">Antes</th>
                  <th className="is-num">Después</th>
                  <th className="is-num">Ganancia</th>
                </tr>
              </thead>
              <tbody>
                {preview.data.rows.map((r) => (
                  <tr key={r.id} className={cx(r.skipped && "text-texto-suave")}>
                    <td data-title>
                      {r.name}
                      {r.skipped && (
                        <span className="block text-sm font-normal text-texto-suave">
                          No cambia: {r.skipped}
                        </span>
                      )}
                    </td>
                    <td data-label="Antes" className="is-num text-texto-suave">
                      {formatMoney(r.beforeCents)}
                    </td>
                    <td data-label="Después" className="is-num font-semibold">
                      {formatMoney(r.afterCents)}
                    </td>
                    <td
                      data-label="Ganancia"
                      className={cx(
                        "is-num",
                        r.marginAfterBp !== null &&
                          r.marginAfterBp < 0 &&
                          "font-semibold text-peligro",
                      )}
                    >
                      {r.marginAfterBp !== null ? formatPercent(r.marginAfterBp) : "—"}
                      {r.marginAfterBp !== null && r.marginAfterBp < 0 && " · perdés"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-borde p-5">
            <Button variant="outline" onClick={() => preview.reset()}>
              Atrás
            </Button>
            <Button
              onClick={() => apply.mutate()}
              disabled={!online || !preview.data.summary.changed}
              busy={apply.isPending}
              busyLabel="Aplicando…"
            >
              {preview.data.summary.changed === 1
                ? "Aplicar 1 precio nuevo"
                : `Aplicar ${preview.data.summary.changed} precios nuevos`}
            </Button>
          </div>
        </Card>
      )}

      {apply.data && (
        <Card label="Listo">
          <EmptyState
            icon={<Check />}
            title={`Listo: ${
              apply.data.changedIds.length === 1
                ? "cambió 1 precio"
                : `cambiaron ${apply.data.changedIds.length} precios`
            }`}
            body="¿Imprimís las etiquetas de lo que cambió?"
            action={
              <>
                <Button variant="outline" onClick={() => navigate("/productos")}>
                  Ahora no
                </Button>
                <Button
                  onClick={() =>
                    navigate(`/productos/etiquetas?ids=${apply.data.changedIds.join(",")}`)
                  }
                >
                  Imprimir etiquetas
                </Button>
              </>
            }
          />
        </Card>
      )}
    </Page>
  );
}
