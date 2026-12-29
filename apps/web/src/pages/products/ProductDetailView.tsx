import { formatDate, formatMoney, formatPercent, formatQty, formatTime } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus, Star, X } from "lucide-react";
import { useState } from "react";
import { useCan } from "../../app/session";
import { fetchProduct, type ProductDetail } from "../../data/products";
import { useSettings } from "../../data/settings";
import { ADJUST_REASONS } from "../../data/stock";
import { Button, IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { List, Row } from "../../ui/List";
import { ProductThumb } from "../../ui/ProductThumb";
import { Tabs } from "../../ui/Segmented";
import { ErrorState, Skeleton } from "../../ui/States";
import { useWide } from "../../ui/useMedia";
import { AdjustStockSheet } from "./AdjustStockSheet";
import { PriceChart } from "./PriceChart";
import { ComboSummary, VariantsCard } from "./ProductExtras";
import { ProductChips, StockChip } from "./StockChip";
import {
  type SupplierLink,
  SupplierLinkSheet,
  useCanLinkSuppliers,
  useSupplierLinkActions,
} from "./SupplierLinkSheet";

type Tab = "general" | "precio" | "stock" | "proveedores" | "historial";

const MOVE_LABEL: Record<string, string> = {
  sale: "Venta",
  return: "Devolución",
  receipt: "Recepción",
  adjustment: "Ajuste",
  waste: "Merma",
  count: "Conteo",
  void: "Anulación",
};

const ACTION_LABEL: Record<string, string> = {
  "product.created": "Alta",
  "product.updated": "Cambio",
  "product.price_changed": "Cambio de precio",
  "product.deleted": "Baja",
  "product.barcode_added": "Código agregado",
  "product.barcode_removed": "Código quitado",
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "precio", label: "Precio" },
  { id: "stock", label: "Stock" },
  { id: "proveedores", label: "Proveedores" },
  { id: "historial", label: "Historial" },
];

const when = (iso: string) => {
  const d = new Date(iso);
  return `${formatDate(d)} ${formatTime(d)}`;
};

export function ProductDetailView({
  id,
  onEdit,
  onClose,
  initialAdjust,
}: {
  id: string;
  initialAdjust?: boolean;
  onEdit: (p: ProductDetail) => void;
  /** Cerrar la ficha (en la compu, al lado de la lista). */
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("general");
  // En el celular, secciones apiladas (§ Productos 2); en la compu, pestañas.
  const stacked = !useWide();
  const seeCosts = useCan("view_costs");
  const canEdit = useCan("change_prices");
  const canAdjust = useCan("adjust_stock");
  const variantsOn = useSettings().features.variants;
  const [adjust, setAdjust] = useState(initialAdjust ?? false);
  const canLink = useCanLinkSuppliers();
  const actions = useSupplierLinkActions();
  const [link, setLink] = useState<{ link: SupplierLink | null } | null>(null);
  const q = useQuery({ queryKey: ["product", id], queryFn: () => fetchProduct(id) });
  if (q.isPending) {
    return (
      <div role="status" aria-label="Cargando" className="flex flex-col gap-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-10" />
        <Skeleton className="h-48" />
      </div>
    );
  }
  if (q.isError)
    return <ErrorState message="No pudimos abrir la ficha." onRetry={() => q.refetch()} />;
  const p = q.data;
  const unit = p.saleUnit === "unit" ? "unit" : "kg";
  const primary = p.suppliers.find((s) => s.isPrimary) ?? p.suppliers[0];
  const lastChange = p.history.find((h) => h.action === "product.price_changed");
  // "Último cambio 28/09 · +6 %": cuánto cambió el precio, no solo cuándo.
  const before = Number(lastChange?.before?.priceCents);
  const after = Number(lastChange?.after?.priceCents);
  const lastChangePct =
    before > 0 && after > 0 && after !== before
      ? Math.round(((after - before) / before) * 100)
      : null;

  const sections: Record<Tab, React.ReactNode> = {
    general: (
      <>
        <dl className="pui-dl">
          <Fact label="Se vende">
            {p.kind === "service"
              ? "Como servicio"
              : p.kind === "combo"
                ? "Como combo"
                : unit === "kg"
                  ? "Por kilo"
                  : "Por unidad"}
          </Fact>
          <Fact label={p.barcodes.length > 1 ? "Códigos de barras" : "Código de barras"}>
            {p.barcodes.length ? p.barcodes.join(", ") : "Sin código"}
          </Fact>
          {/* Solo lo que tiene dato: las filas en "—" o "Ninguna" no suman. */}
          {p.internalCode && <Fact label="Código interno">{p.internalCode}</Fact>}
          {p.categoryName && <Fact label="Categoría">{p.categoryName}</Fact>}
          {p.location && <Fact label="Ubicación">{p.location}</Fact>}
          {p.ageRestricted && <Fact label="Restricción">Mayores de 18</Fact>}
          {p.purchaseUnitName && (
            <Fact label="Se compra por">
              {p.purchaseUnitName} × {formatQty(p.purchaseUnitQty ?? 1)}
            </Fact>
          )}
          {p.linked.length > 0 && (
            <Fact label="Presentaciones vinculadas">
              {p.linked.map((l) => `${l.name} (× ${formatQty(l.factor)})`).join(", ")}
            </Fact>
          )}
          {p.stockBaseId && (
            <Fact label="Comparte stock">
              Sí, con su producto base (× {formatQty(p.stockBaseFactor ?? 1)})
            </Fact>
          )}
          {p.kind === "service" && p.commissionBp != null && (
            <Fact label="Comisión">{formatPercent(p.commissionBp, { decimals: 1 })}</Fact>
          )}
          {p.variantOfId && <Fact label="Variante">{p.variantName}</Fact>}
        </dl>
        {p.kind === "combo" && <ComboSummary id={p.id} />}
        {variantsOn && p.kind === "product" && !p.variantOfId && (
          <VariantsCard product={p} canEdit={canEdit} />
        )}
      </>
    ),
    precio: (
      <>
        {seeCosts && <PriceChart p={p} />}
        <dl className="pui-dl">
          <Fact label={unit === "kg" ? "Precio por kilo" : "Precio de venta"}>
            {formatMoney(p.priceCents)}
          </Fact>
          {seeCosts && (
            <Fact label="Último costo">
              {p.costCents != null ? formatMoney(p.costCents) : "Sin costo"}
            </Fact>
          )}
          {seeCosts && p.avgCostCents != null && p.avgCostCents !== p.costCents && (
            <Fact label="Costo promedio">{formatMoney(p.avgCostCents)}</Fact>
          )}
          {seeCosts && p.marginBp != null && (
            <Fact label="Ganancia sobre el costo">
              <span className={p.marginBp < 0 ? "text-peligro" : undefined}>
                {formatPercent(p.marginBp)}
              </span>
            </Fact>
          )}
          {p.fixedPrice && <Fact label="Precio fijo">Queda afuera del cambio masivo</Fact>}
          {primary && (
            <Fact label="Proveedor principal">
              {primary.name}
              {primary.supplierCode ? ` · ${primary.supplierCode}` : ""}
            </Fact>
          )}
          {lastChange && (
            <Fact label="Último cambio">
              {formatDate(new Date(lastChange.createdAt)).slice(0, 5)}
              {lastChangePct !== null
                ? ` · ${lastChangePct > 0 ? "+" : "−"}${Math.abs(lastChangePct)} %`
                : ""}
            </Fact>
          )}
        </dl>
      </>
    ),
    stock: (
      <>
        <dl className="pui-dl">
          <Fact label="Hay">{formatQty(p.stockQty, unit)}</Fact>
          <Fact label="Mínimo">
            {p.minStock != null ? formatQty(p.minStock, unit) : "Sin mínimo"}
          </Fact>
          {p.lots.map((l) => (
            <Fact key={l.id} label={`Lote ${l.code ?? ""}`.trim()}>
              {formatQty(l.qtyRemaining, unit)} · vence {formatDate(l.expiresOn)}
            </Fact>
          ))}
        </dl>
        <div className="flex flex-col gap-1">
          <h3 className="pui-title pui-title--xs">Movimientos</h3>
          {p.movements.length === 0 ? (
            <p className="m-0 text-texto-suave">Sin movimientos todavía.</p>
          ) : (
            <List divided label="Movimientos del producto">
              {p.movements.map((m) => (
                <Row
                  key={m.id}
                  dense
                  className="-mx-3"
                  title={`${MOVE_LABEL[m.kind] ?? m.kind}${m.status === "pending" ? " · para aprobar" : ""}`}
                  detail={[
                    when(m.createdAt),
                    m.reason &&
                      (ADJUST_REASONS[m.reason as keyof typeof ADJUST_REASONS] ?? m.reason),
                    (m as { note?: string | null }).note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  trailing={
                    <span className={m.qty > 0 ? "text-exito" : undefined}>
                      {m.qty > 0 ? "+" : "−"}
                      {formatQty(Math.abs(m.qty), unit)}
                    </span>
                  }
                />
              ))}
            </List>
          )}
        </div>
      </>
    ),
    proveedores: (
      <>
        {p.suppliers.length ? (
          <ul
            className="m-0 flex list-none flex-col divide-y divide-borde p-0"
            aria-label="Proveedores del producto"
          >
            {p.suppliers.map((s) => (
              <li key={s.supplierId} className="flex flex-col gap-2 py-3 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {s.name}
                      {s.isPrimary && (
                        <Chip tone="marca" icon={Star}>
                          Principal
                        </Chip>
                      )}
                    </span>
                    <span className="text-sm text-texto-suave">
                      {[
                        s.supplierCode ? `Código ${s.supplierCode}` : "Sin código",
                        s.packQty != null ? `bulto × ${formatQty(s.packQty)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  {seeCosts && (
                    <span className="tnum shrink-0 font-semibold">
                      {s.costCents != null ? formatMoney(s.costCents) : "Sin costo"}
                    </span>
                  )}
                </div>
                {canLink && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="neutral"
                      onClick={() =>
                        setLink({
                          link: {
                            ...s,
                            productId: p.id,
                            supplierName: s.name,
                            productName: p.name,
                          },
                        })
                      }
                    >
                      Editar vínculo
                    </Button>
                    {!s.isPrimary && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={actions.save.isPending}
                        onClick={() =>
                          actions.makePrimary({ ...s, productId: p.id, supplierName: s.name })
                        }
                      >
                        Hacer principal
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-texto-suave">
            Sin proveedor cargado.
            {canLink ? " Agregá a quién se lo comprás para armar los pedidos." : ""}
          </p>
        )}
        {canLink && (
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            icon={<Plus aria-hidden />}
            onClick={() => setLink({ link: null })}
          >
            Agregar proveedor
          </Button>
        )}
      </>
    ),
    historial: p.history.length ? (
      <List divided label="Historial del producto">
        {p.history.map((h) => (
          <Row
            key={h.id}
            dense
            className="-mx-3"
            title={ACTION_LABEL[h.action] ?? "Cambio"}
            detail={
              <span className="whitespace-normal">
                {when(h.createdAt)}
                {h.after && "priceCents" in h.after && h.before
                  ? ` · ${formatMoney(Number(h.before.priceCents))} → ${formatMoney(Number(h.after.priceCents))}`
                  : ""}
                {h.note ? ` · ${h.note}` : ""}
              </span>
            }
          />
        ))}
      </List>
    ) : (
      <p className="m-0 text-texto-suave">Sin cambios registrados.</p>
    ),
  };
  const code = p.barcodes[0] ?? (p.internalCode ? `código ${p.internalCode}` : null);

  return (
    <div className={cx("flex min-h-0 flex-col", stacked ? "gap-4" : "flex-1 gap-5")}>
      <header className="flex items-start gap-4">
        <ProductThumb className="size-14 max-sm:hidden" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            <h2 className="pui-title pui-title--sm text-pretty">{p.name}</h2>
            <p className="m-0 text-sm text-texto-suave">
              {[p.categoryName, code].filter(Boolean).join(" · ")}
            </p>
          </div>
          <p className="tnum m-0 text-2xl font-semibold tracking-[-.02em]">
            {formatMoney(p.priceCents)}
            {unit === "kg" && (
              <span className="text-base font-medium tracking-normal text-texto-suave">
                {" "}
                el kilo
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <StockChip p={p} />
            <ProductChips p={p} />
          </div>
        </div>
        {onClose && (
          <IconButton label="Cerrar la ficha" tone="soft" size="sm" onClick={onClose}>
            <X aria-hidden />
          </IconButton>
        )}
      </header>
      {stacked ? (
        TABS.map((t) => (
          <Card key={t.id} title={t.label}>
            {sections[t.id]}
          </Card>
        ))
      ) : (
        <>
          <Tabs label="Partes de la ficha" value={tab} onChange={setTab} tabs={TABS} />
          <div role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
            {sections[tab]}
          </div>
        </>
      )}
      {(canEdit || canAdjust) && (
        <div
          className={cx(
            "flex gap-2",
            stacked
              ? "sticky bottom-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+12px)] z-10 rounded-card bg-superficie p-3 shadow-flota md:bottom-4"
              : "border-t border-borde pt-4",
          )}
        >
          {canAdjust && p.kind !== "service" && (
            <Button variant="outline" className="flex-1" onClick={() => setAdjust(true)}>
              Ajustar stock
            </Button>
          )}
          {canEdit && (
            <Button className="flex-1" onClick={() => onEdit(p)}>
              Editar
            </Button>
          )}
        </div>
      )}
      {adjust && <AdjustStockSheet productId={p.id} onClose={() => setAdjust(false)} />}
      {link && (
        <SupplierLinkSheet
          from="product"
          productId={p.id}
          link={link.link}
          firstLink={p.suppliers.length === 0}
          takenIds={p.suppliers.map((s) => s.supplierId)}
          onClose={() => setLink(null)}
        />
      )}
    </div>
  );
}
