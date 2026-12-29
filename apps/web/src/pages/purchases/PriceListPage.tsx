import { formatMoney, formatPercent, plural } from "@mostrador/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useGrant } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { SelectField, TextField, Toggle } from "../../ui/Field";
import { FileField } from "../../ui/FileField";
import { List, Row as ListRow } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { toast } from "../../ui/toast";
import { readSheetFile } from "../products/ImportPage";
import type { Supplier } from "./SuppliersPage";

type Row = { code: string | null; description: string; costCents: number };
type Match = {
  index: number;
  code: string | null;
  description: string;
  productId: string;
  name: string;
  priceCents: number;
  oldCostCents: number | null;
  newCostCents: number;
  changeBp: number | null;
};
type Preview = { matched: Match[]; unmatched: (Row & { index: number })[]; changed: number };

/** "$ 2.100,50", "2100,5" o "2100.5" (Excel) → centavos. */
export function cellCents(v: string): number | null {
  const t = v.replace(/[$\s]/g, "");
  if (!t) return null;
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const guess = (headers: string[], words: RegExp) =>
  Math.max(
    0,
    headers.findIndex((h) => words.test(h.toLowerCase())),
  );

/** Lista de precios del proveedor: importar su Excel, relacionar códigos y ver qué costos cambian. */
export function PriceListPage() {
  const can = useGrant("view_costs") === "allow";
  const navigate = useNavigate();
  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<Supplier[]>("/api/suppliers"),
    enabled: can,
  });
  const [supplierId, setSupplierId] = useState("");
  const [sheet, setSheet] = useState<string[][] | null>(null);
  const [cols, setCols] = useState({ code: 0, description: 1, cost: 2 });
  const [vatIncluded, setVatIncluded] = useState(true);
  const [discount, setDiscount] = useState("0");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [linking, setLinking] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const headers = sheet?.[0] ?? [];
  const rows: Row[] = (sheet ?? [])
    .slice(1)
    .map((r) => ({
      code: r[cols.code]?.trim() || null,
      description: r[cols.description]?.trim() ?? "",
      costCents: cellCents(r[cols.cost] ?? "") ?? -1,
    }))
    .filter((r) => r.costCents >= 0 && (r.code || r.description));
  const terms = {
    vatIncluded,
    vatBp: 2100,
    discountBp: Math.round((Number(discount.replace(",", ".")) || 0) * 100),
  };
  const preview = useMutation({
    mutationFn: () =>
      api<Preview>(`/api/suppliers/${supplierId}/price-list/preview`, {
        body: { terms, rows, links },
      }),
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo leer la lista."),
  });
  const apply = useMutation({
    mutationFn: () =>
      api<{ updated: number; changed: string[] }>(`/api/suppliers/${supplierId}/price-list/apply`, {
        body: {
          items: (preview.data?.matched ?? []).map((m) => ({
            productId: m.productId,
            supplierCode: m.code,
            costCents: m.newCostCents,
          })),
        },
      }),
    onSuccess: (r) =>
      toast({
        text: `Costos guardados: ${r.changed.length} cambiaron y quedan con "Revisar precio"`,
      }),
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  const found = useLive(
    async () => {
      const q = search.trim().toLowerCase();
      if (q.length < 2) return [];
      return (
        await localDb()
          .products.filter((p) => p.name.toLowerCase().includes(q))
          .limit(6)
          .toArray()
      ).map((p) => ({ id: p.id, name: p.name }));
    },
    [search],
    [],
  );
  if (!can) return <NoPermissionFor perm="view_costs" />;
  const m = preview.data;
  // "86 costos cambian, en promedio +7 %" (§ Flujos clave 4).
  const moved = (m?.matched ?? []).filter((x) => x.changeBp != null && x.changeBp !== 0);
  const avgBp = moved.length
    ? Math.round(moved.reduce((t, x) => t + (x.changeBp ?? 0), 0) / moved.length)
    : null;
  return (
    <Page>
      <PageHeader
        title="Lista de precios del proveedor"
        detail="Subí su planilla y mirá qué costos cambian antes de guardar."
        back={{ label: "Volver a Proveedores", to: "/compras/proveedores" }}
      />
      <Card as="div" className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Proveedor"
          value={supplierId}
          onChange={(e) => setSupplierId(e.target.value)}
        >
          <option value="">Elegí</option>
          {(suppliers.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <FileField
          label="Archivo (.xlsx o .csv)"
          inputLabel="Archivo de la lista"
          accept=".xlsx,.csv,.txt"
          onFile={async (f) => {
            try {
              const s = await readSheetFile(f);
              const h = s[0] ?? [];
              setSheet(s);
              setCols({
                code: guess(h, /c[oó]d|art|sku|ean/),
                description: guess(h, /desc|prod|nombre|art[ií]culo/),
                cost: guess(h, /costo|precio|lista|importe/),
              });
              setError(null);
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        />
        {sheet && (
          <>
            {(["code", "description", "cost"] as const).map((k) => (
              <SelectField
                key={k}
                label={
                  k === "code"
                    ? "Columna del código"
                    : k === "description"
                      ? "Columna de la descripción"
                      : "Columna del costo"
                }
                value={String(cols[k])}
                onChange={(e) => setCols((c) => ({ ...c, [k]: Number(e.target.value) }))}
              >
                {headers.map((h, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: la columna es su posición en la planilla
                  <option key={i} value={i}>
                    {h || `Columna ${i + 1}`}
                  </option>
                ))}
              </SelectField>
            ))}
            <TextField
              label="Bonificación %"
              inputMode="decimal"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
            <Toggle
              label="Los costos vienen con IVA"
              checked={vatIncluded}
              onChange={setVatIncluded}
            />
          </>
        )}
        {error && (
          <Notice tone="error" role="alert" className="sm:col-span-2">
            {error}
          </Notice>
        )}
        <Button
          className="justify-self-start sm:col-span-2"
          // Con la vista previa a la vista, la primaria pasa a "Guardar costos".
          variant={preview.data ? "secondary" : "primary"}
          disabled={!supplierId || !rows.length}
          busy={preview.isPending}
          busyLabel="Comparando…"
          onClick={() => preview.mutate()}
        >
          {rows.length
            ? `Ver qué cambia (${plural(rows.length, "fila", "filas")})`
            : "Ver qué cambia"}
        </Button>
      </Card>
      {m && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <strong>{m.matched.length}</strong> relacionados · <strong>{m.changed}</strong>{" "}
              cambian de costo
              {avgBp !== null
                ? `, en promedio ${avgBp > 0 ? "+" : "−"}${formatPercent(Math.abs(avgBp))}`
                : ""}{" "}
              · <strong>{m.unmatched.length}</strong> sin relacionar
            </span>
            <span className="flex-1" />
            <Button
              disabled={!m.matched.length || apply.isSuccess}
              busy={apply.isPending}
              busyLabel="Guardando…"
              onClick={() => apply.mutate()}
            >
              Guardar costos
            </Button>
            {apply.isSuccess && (
              <Button
                variant="secondary"
                onClick={() => navigate(`/productos/precios?proveedor=${supplierId}`)}
              >
                Ir al cambio masivo de precios
              </Button>
            )}
          </div>
          <div className="pui-table-wrap">
            <table className="pui-table pui-table--cards md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Código</th>
                  <th className="is-num">Costo actual</th>
                  <th className="is-num">Costo nuevo</th>
                  <th className="is-num">Cambio</th>
                </tr>
              </thead>
              <tbody>
                {m.matched.map((x) => (
                  <tr key={x.index}>
                    <td data-title>{x.name}</td>
                    <td data-label="Código" className="text-texto-suave">
                      {x.code ?? "—"}
                    </td>
                    <td data-label="Costo actual" className="is-num">
                      {x.oldCostCents != null ? formatMoney(x.oldCostCents) : "—"}
                    </td>
                    <td data-label="Costo nuevo" className="is-num font-semibold">
                      {formatMoney(x.newCostCents)}
                    </td>
                    <td data-label="Cambio" className="is-num">
                      {x.changeBp ? (
                        <Chip tone={x.changeBp > 0 ? "alerta" : "ok"}>
                          {x.changeBp > 0 ? "+" : "−"}
                          {formatPercent(Math.abs(x.changeBp))}
                        </Chip>
                      ) : (
                        <span className="text-texto-suave">igual</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {m.unmatched.length > 0 && (
            <Card flush title="Sin relacionar">
              {m.unmatched.slice(0, 100).map((u) => (
                <div
                  key={u.index}
                  className="flex min-h-16 flex-wrap items-center gap-3 border-t border-borde px-5 py-2.5"
                >
                  <span className="flex-1">
                    {u.description}{" "}
                    <span className="text-texto-suave">{u.code ? `· ${u.code}` : ""}</span>
                  </span>
                  <span className="tnum">{formatMoney(u.costCents)}</span>
                  {linking === u.index ? (
                    <span className="flex w-full flex-col gap-1">
                      <TextField
                        label="Buscar el producto"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                      {found.length > 0 && (
                        <List className="-mx-3">
                          {found.map((p) => (
                            <ListRow
                              key={p.id}
                              dense
                              title={p.name}
                              onClick={() => {
                                setLinks((l) => ({ ...l, [String(u.index)]: p.id }));
                                setLinking(null);
                                setSearch("");
                              }}
                            />
                          ))}
                        </List>
                      )}
                    </span>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setLinking(u.index)}>
                      Relacionar
                    </Button>
                  )}
                </div>
              ))}
              {Object.keys(links).length > 0 && (
                <div className="border-t border-borde p-5">
                  <Button variant="secondary" onClick={() => preview.mutate()}>
                    Volver a calcular con lo relacionado
                  </Button>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </Page>
  );
}
