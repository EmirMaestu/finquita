import { formatDate, formatMoney, formatQty, orderNumber, plural } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { api } from "../../data/api";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { CellInput } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { keepMoney } from "../../ui/Money";
import { Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { useWide } from "../../ui/useMedia";
import { PurchasesHeader } from "./PurchasesTabs";
import { DAYS } from "./SuppliersPage";

export type SuggestedLine = {
  productId: string;
  name: string;
  unit: "unit" | "kg";
  stock: number;
  minStock: number | null;
  dailySales: number;
  onOrder: number;
  packQty: number | null;
  packName: string | null;
  suggested: number;
  packs: number | null;
  reason: "sales" | "minimum" | "shortage";
  explanation: string;
  costCents?: number | null;
};

export type SuggestedOrder = {
  supplierId: string;
  supplierName: string;
  delivery: string;
  daysToCover: number;
  minOrderCents: number | null;
  count: number;
  openOrders?: number[];
  drafts?: { id: string; number: number }[];
  totalCents?: number;
  lines?: SuggestedLine[];
};

const qtyText = (q: number, unit: "unit" | "kg") => formatQty(q, unit);
const parseQty = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;

/** Lo que está mal en la cantidad a pedir, dicho al lado del campo (ronda 3). */
export function qtyProblem(raw: string, l: Pick<SuggestedLine, "unit">): string | null {
  const n = parseQty(raw);
  if (n < 0) return "No puede ser negativa";
  if (n > 100_000) return "Hasta 100.000";
  if (l.unit === "unit" && !Number.isInteger(n)) return "Se pide por unidad: un número entero";
  return null;
}

/** Pedido sugerido por proveedor: tabla editable (Tab y Enter) con la cuenta explicada. */
export function SuggestedPage({
  actions,
}: {
  actions?: (
    o: SuggestedOrder,
    qty: Record<string, number>,
    problem: string | null,
  ) => React.ReactNode;
}) {
  const can = useCan("build_orders");
  const wide = useWide();
  const [params, setParams] = useSearchParams();
  const summary = useQuery({
    queryKey: ["suggested"],
    queryFn: () => api<SuggestedOrder[]>("/api/purchasing/suggested"),
    enabled: can,
  });
  const withLines = (summary.data ?? []).filter((o) => o.count > 0);
  // Proveedores sin nada para pedir porque su pedido está en camino: se dicen, no se esconden.
  const inTransit = (summary.data ?? []).filter((o) => !o.count && o.openOrders?.length);
  const supplierId = params.get("proveedor") ?? withLines[0]?.supplierId ?? null;
  const detail = useQuery({
    queryKey: ["suggested", supplierId],
    queryFn: () => api<SuggestedOrder[]>(`/api/purchasing/suggested?supplierId=${supplierId}`),
    enabled: can && !!supplierId,
  });
  const order = detail.data?.[0];
  const [qty, setQty] = useState<Record<string, string>>({});
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!order?.lines) return;
    setQty(
      Object.fromEntries(
        order.lines.map((l) => [l.productId, String(l.suggested).replace(".", ",")]),
      ),
    );
    setFocus(order.lines[0]?.productId ?? null);
  }, [order]);

  if (!can) return <NoPermissionFor perm="build_orders" />;
  const lines = order?.lines ?? [];
  const n = (id: string) => parseQty(qty[id] ?? "0");
  const costs = lines.some((l) => l.costCents !== undefined);
  const total = lines.reduce((s, l) => s + Math.round((l.costCents ?? 0) * n(l.productId)), 0);
  const packs = lines.reduce(
    (s, l) => s + (l.packQty ? Math.ceil(n(l.productId) / l.packQty) : 0),
    0,
  );
  const focused = lines.find((l) => l.productId === focus);
  const reachesMin = order?.minOrderCents == null || total >= order.minOrderCents;
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = document.querySelector<HTMLInputElement>(`[data-sug-row="${i + 1}"]`);
    next?.focus();
    next?.select();
  };

  const problems = lines
    .map((l) => ({ l, p: qtyProblem(qty[l.productId] ?? "", l) }))
    .filter((x) => x.p);
  const qtyInput = (l: SuggestedLine, i: number) => {
    const p = qtyProblem(qty[l.productId] ?? "", l);
    const pack =
      !p && l.packQty && n(l.productId) % l.packQty
        ? `No completa ${(l.packName ?? "la caja").toLowerCase()} de ${l.packQty}`
        : null;
    return (
      <span className="inline-flex flex-col items-end gap-0.5">
        <CellInput
          aria-label={`Pedir ${l.name}`}
          data-sug-row={i}
          inputMode="decimal"
          value={qty[l.productId] ?? ""}
          onFocus={(e) => {
            setFocus(l.productId);
            e.currentTarget.select();
          }}
          onChange={(e) =>
            setQty((q) => ({
              ...q,
              [l.productId]: e.target.value.replace(/[^\d,.-]/g, ""),
            }))
          }
          onKeyDown={(e) => onEnter(e, i)}
          aria-invalid={p ? true : undefined}
          className="w-22"
        />
        {p ? (
          <span className="text-xs font-semibold text-peligro">{p}</span>
        ) : pack ? (
          <span className="text-xs text-alerta">{pack}</span>
        ) : null}
      </span>
    );
  };
  return (
    <Page>
      <PurchasesHeader />
      {summary.isPending ? (
        <SkeletonList />
      ) : summary.isError ? (
        <ErrorState onRetry={() => summary.refetch()} />
      ) : !withLines.length ? (
        <EmptyState
          title="No hace falta pedir nada"
          body="Ningún producto está debajo del mínimo ni se queda corto antes de la próxima entrega."
        />
      ) : (
        <>
          <nav className="pui-chips" aria-label="Proveedores">
            {withLines.map((o) => (
              <FilterChip
                key={o.supplierId}
                active={o.supplierId === supplierId}
                count={o.count}
                onClick={() => setParams({ proveedor: o.supplierId })}
              >
                {o.supplierName}
              </FilterChip>
            ))}
            {/* Los que no tienen nada para pedir porque su pedido ya está en camino: se dicen
                con su nombre, al lado de los demás, y no adentro del pedido de otro (ronda 3). */}
            {inTransit.map((o) => (
              <span
                key={o.supplierId}
                className="inline-flex min-h-9 items-center rounded-full border border-dashed border-borde-fuerte px-3 text-sm text-texto-suave"
              >
                {o.supplierName} · pedido {(o.openOrders ?? []).map(orderNumber).join(", ")} en
                camino
              </span>
            ))}
          </nav>
          {detail.isPending || !order ? (
            <SkeletonList />
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
              <section className="pui-card pui-card--flush">
                <div className="flex flex-col gap-1 border-b border-borde px-5 py-4">
                  <h2 className="pui-title pui-title--sm">
                    Pedido sugerido · {order.supplierName}
                  </h2>
                  <div className="text-texto-suave">
                    Entrega{" "}
                    {DAYS[new Date(`${order.delivery}T12:00:00-03:00`).getDay()]?.toLowerCase()}{" "}
                    {formatDate(order.delivery).slice(0, 5)} · cubre {order.daysToCover} días
                    {order.minOrderCents != null
                      ? ` · mínimo ${formatMoney(order.minOrderCents)}`
                      : ""}
                  </div>
                  {(order.drafts ?? []).length > 0 && (
                    <Notice tone="warn" role="status" className="mt-2">
                      Ya tenés{" "}
                      {(order.drafts ?? []).map((d, i) => (
                        <span key={d.id}>
                          {i > 0 ? ", " : ""}
                          <Link className="font-semibold underline" to={`/compras/pedidos/${d.id}`}>
                            el pedido {orderNumber(d.number)}
                          </Link>
                        </span>
                      ))}{" "}
                      en borrador para {order.supplierName}. Si guardás este, quedan dos pedidos.
                    </Notice>
                  )}
                </div>
                {wide ? (
                  <div className="overflow-x-auto">
                    <table className="pui-table [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th className="is-num">Stock</th>
                          <th className="is-num hidden min-[1440px]:table-cell">Venta/día</th>
                          <th className="is-num">Sugerido</th>
                          <th className="is-num">Pedir</th>
                          {costs && <th className="is-num">Subtotal</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((l, i) => (
                          <tr
                            key={l.productId}
                            onClick={() => setFocus(l.productId)}
                            className={focus === l.productId ? "bg-marca-suave/50" : undefined}
                          >
                            <td>
                              <div className="font-medium">{l.name}</div>
                              <div className="text-texto-suave">
                                {[
                                  l.packQty &&
                                    `${(l.packName ?? "caja").toLowerCase()} de ${l.packQty}`,
                                  costs && l.costCents != null && `${formatMoney(l.costCents)} c/u`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            </td>
                            <td
                              className={cx("is-num", l.stock <= 0 && "font-semibold text-peligro")}
                            >
                              {qtyText(l.stock, l.unit)}
                            </td>
                            <td className="is-num hidden min-[1440px]:table-cell">
                              {String(Math.round(l.dailySales * 10) / 10).replace(".", ",")}
                            </td>
                            <td className="is-num text-texto-suave">
                              {qtyText(l.suggested, l.unit)}
                            </td>
                            <td className="is-num">{qtyInput(l, i)}</td>
                            {costs && (
                              <td className="is-num font-semibold">
                                {formatMoney(Math.round((l.costCents ?? 0) * n(l.productId)))}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <ul className="m-0 list-none p-0" aria-label="Productos del pedido">
                    {lines.map((l, i) => (
                      <li
                        key={l.productId}
                        className={cx(
                          "flex flex-wrap items-center gap-3 border-t border-borde px-5 py-3 first:border-t-0",
                          focus === l.productId && "bg-marca-suave/50",
                        )}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => setFocus(l.productId)}
                        >
                          <span className="block font-medium">{l.name}</span>
                          <span className="block text-sm text-texto-suave">
                            stock {qtyText(l.stock, l.unit)} · vende{" "}
                            {String(Math.round(l.dailySales * 10) / 10).replace(".", ",")}/día
                            {l.packQty
                              ? ` · ${(l.packName ?? "caja").toLowerCase()} de ${l.packQty}`
                              : ""}
                            {costs && l.costCents != null ? ` · ${formatMoney(l.costCents)}` : ""}
                          </span>
                        </button>
                        {qtyInput(l, i)}
                        {/* En el celular la cuenta va debajo del producto elegido, no al final. */}
                        {focus === l.productId && (
                          <p className="m-0 w-full basis-full text-sm text-texto-suave">
                            {l.explanation}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {/* El total va una sola vez, en el resumen de al lado (o de abajo en el celular). */}
                {wide && (
                  <div className="border-t border-borde px-5 py-3 text-sm text-texto-suave">
                    <Key>Enter</Key> pasa al producto siguiente
                  </div>
                )}
              </section>
              <aside className="flex flex-col gap-4 xl:sticky xl:top-6">
                {focused && wide && (
                  <Card label="La cuenta" title={focused.name} tone="soft" className="gap-1">
                    <p aria-live="polite">{focused.explanation}</p>
                  </Card>
                )}
                <Card label="Resumen del pedido" className="gap-3">
                  <div className="text-texto-suave">
                    {plural(lines.length, "producto", "productos")}
                    {packs ? ` · ${plural(packs, "bulto", "bultos")}` : ""}
                  </div>
                  {costs && (
                    <>
                      <div>
                        <div className="text-texto-suave">Total estimado</div>
                        <div className="pui-money pui-money--lg">{formatMoney(total)}</div>
                      </div>
                      {order.minOrderCents != null && (
                        <Notice tone={reachesMin ? "ok" : "warn"}>
                          {reachesMin
                            ? keepMoney(`Supera el mínimo de ${formatMoney(order.minOrderCents)}`)
                            : keepMoney(
                                `Faltan ${formatMoney(order.minOrderCents - total)} para el pedido mínimo de ${formatMoney(order.minOrderCents)}`,
                              )}
                        </Notice>
                      )}
                    </>
                  )}
                  {problems.length > 0 && (
                    <Notice tone="error" role="alert">
                      Revisá{" "}
                      {problems.length === 1
                        ? problems[0]?.l.name
                        : `${problems.length} cantidades`}
                      :{" "}
                      {problems.length === 1
                        ? problems[0]?.p?.toLowerCase()
                        : "están marcadas en rojo"}
                      .
                    </Notice>
                  )}
                  {actions?.(
                    order,
                    Object.fromEntries(lines.map((l) => [l.productId, n(l.productId)])),
                    problems.length ? "Revisá las cantidades marcadas en rojo." : null,
                  )}
                </Card>
              </aside>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
