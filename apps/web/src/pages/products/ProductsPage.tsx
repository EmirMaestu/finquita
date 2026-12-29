import { formatMoney, formatPercent, plural } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileSpreadsheet,
  Package,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useCan } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { api } from "../../data/api";
import {
  fetchCategories,
  fetchProducts,
  type ProductDetail,
  type ProductFilter,
  type ProductItem,
} from "../../data/products";
import { useSettings } from "../../data/settings";
import { IconBubble } from "../../ui/Avatar";
import { Button, IconButton } from "../../ui/Button";
import { SectionHead } from "../../ui/Card";
import { Checkbox } from "../../ui/Checkbox";
import { ChipSelect, FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { DetailPanel, SplitView } from "../../ui/DetailPanel";
import { SelectField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Menu } from "../../ui/Menu";
import { Page, PageHeader } from "../../ui/Page";
import { SearchField } from "../../ui/SearchField";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, ErrorState, OfflineBanner, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { CategoryOptions } from "./CategoryOptions";
import { ProductDetailView } from "./ProductDetailView";
import { ProductForm } from "./ProductForm";
import { ProductChips, StockChip } from "./StockChip";

// A la vista, los tres filtros de todos los días; el resto, en "Más filtros".
const FILTERS: { id: ProductFilter | null; label: string }[] = [
  { id: null, label: "Todos" },
  { id: "low", label: "Stock bajo" },
  { id: "out", label: "Sin stock" },
];
const MORE_FILTERS: { id: ProductFilter; label: string; costs?: boolean; lots?: boolean }[] = [
  { id: "negative", label: "Stock negativo" },
  { id: "expiring", label: "Por vencer", lots: true },
  { id: "stale", label: "Sin tocar 30 días" },
  { id: "no_cost", label: "Sin costo", costs: true },
  { id: "inactive", label: "Inactivos" },
];

/** Catálogo vacío: los caminos para cargarlo, del más cómodo al más manual. */
function EmptyCatalog({
  onNew,
  canEdit,
  canCreate,
}: {
  onNew: () => void;
  canEdit: boolean;
  canCreate: boolean;
}) {
  if (!canCreate)
    return (
      <EmptyState
        icon={<Package />}
        title="Todavía no hay productos"
        body="Los cargan el dueño o el encargado. Cuando estén, los ves acá."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <SectionHead title="¿Cómo querés cargar tus productos?" />
      <List card label="Formas de cargar productos">
        {canEdit && (
          <Row
            to="/productos/importar"
            leading={<IconBubble icon={FileSpreadsheet} />}
            title="Importar desde Excel"
            detail="Subís tu lista y nos decís qué es cada columna."
            chevron
          />
        )}
        <Row
          to="/productos/carga"
          leading={<IconBubble icon={ScanBarcode} />}
          title="Escanear uno por uno"
          detail="Con la pistola o la cámara: código, nombre, precio y el siguiente."
          chevron
        />
        <Row
          to="/vender"
          leading={<IconBubble icon={ShoppingCart} />}
          title="Empezar a vender"
          detail="Lo que no está cargado se da de alta al escanearlo."
          chevron
        />
        {canEdit && (
          <Row
            onClick={onNew}
            leading={<IconBubble icon={Pencil} />}
            title="Cargar uno a mano"
            detail="Nombre, precio y lo que quieras completar."
            chevron
          />
        )}
      </List>
    </div>
  );
}

function ChangeCategory({
  ids,
  open,
  onClose,
}: {
  ids: string[];
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ["categories"], queryFn: fetchCategories, enabled: open });
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: async () => {
      setError(null);
      for (const id of ids)
        await api(`/api/products/${id}`, {
          method: "PATCH",
          body: { changes: { categoryId: categoryId || null } },
        });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["products"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "No se pudo cambiar la categoría."),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Cambiar categoría de ${plural(ids.length, "producto", "productos")}`}
      error={error}
      footer={
        <Button
          className="flex-1"
          onClick={() => m.mutate()}
          busy={m.isPending}
          busyLabel="Cambiando…"
        >
          Cambiar categoría
        </Button>
      }
    >
      <SelectField
        label="Categoría nueva"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">Sin categoría</option>
        <CategoryOptions categories={cats.data} />
      </SelectField>
    </Sheet>
  );
}

export function ProductsPage() {
  const { layout } = useViewport();
  const desktop = layout === "desktop" || layout === "wide";
  const navigate = useNavigate();
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const seeCosts = useCan("view_costs");
  const canEdit = useCan("change_prices");
  // Dar de alta un producto: quien cambia precios o quien vende (alta rápida); el repositor, no.
  const canSell = useCan("sell");
  const canCreate = canEdit || canSell;
  const { features } = useSettings();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<ProductFilter | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<{ product: ProductItem | ProductDetail | null } | null>(null);
  const [catSheet, setCatSheet] = useState(false);
  const openId = desktop ? (search.get("p") ?? params.id ?? null) : (params.id ?? null);
  const adjustNow = search.get("ajustar") === "1";

  const list = useQuery({
    queryKey: ["products", { q, filter }],
    queryFn: () => fetchProducts({ q: q || undefined, filter: filter ?? undefined, limit: 200 }),
    placeholderData: (prev) => prev,
  });
  const items = list.data?.items ?? [];
  // El total del catálogo (sin búsqueda ni filtro), para que el buscador no diga "0 productos".
  const [catalogTotal, setCatalogTotal] = useState(0);
  useEffect(() => {
    if (list.data && !q && !filter) setCatalogTotal(list.data.total);
  }, [list.data, q, filter]);
  const allChecked = items.length > 0 && items.every((i) => selected.has(i.id));
  const ids = useMemo(() => [...selected], [selected]);

  const open = (id: string) => {
    if (desktop) setSearch({ p: id });
    else navigate(`/productos/${id}`);
  };
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };
  const close = () => (params.id ? navigate("/productos") : setSearch({}));

  if (!desktop && params.id) {
    return (
      <Page>
        <DetailPanel label="Ficha del producto" backLabel="Productos" onBack={close}>
          <ProductDetailView
            initialAdjust={adjustNow}
            id={params.id}
            onEdit={(p) => setForm({ product: p })}
          />
        </DetailPanel>
        {form && <ProductForm open product={form.product} onClose={() => setForm(null)} />}
      </Page>
    );
  }

  // Las mismas acciones en la compu y en el celular (el celular no las tenía).
  const actions = [
    { label: "Modo carga", onSelect: () => navigate("/productos/carga"), hidden: !canCreate },
    {
      label: "Importar productos",
      onSelect: () => navigate("/productos/importar"),
      hidden: !canEdit,
    },
    {
      label: "Cambio masivo de precios",
      onSelect: () => navigate("/productos/precios"),
      hidden: !canEdit,
    },
    {
      label: "Categorías",
      onSelect: () => navigate("/productos/categorias"),
      hidden: !canEdit,
    },
    { label: "Etiquetas de góndola", onSelect: () => navigate("/productos/etiquetas") },
    { label: "Planilla de códigos", onSelect: () => navigate("/productos/planilla") },
    { label: "Movimientos de stock", onSelect: () => navigate("/productos/movimientos") },
    {
      label: "Conteos de inventario",
      onSelect: () => navigate("/productos/conteos"),
      hidden: !features.counts,
    },
    {
      label: "Promociones",
      onSelect: () => navigate("/productos/promociones"),
      hidden: !features.promotions || !canEdit,
    },
    {
      label: "Vencimientos",
      onSelect: () => navigate("/productos/vencimientos"),
      hidden: !features.lots,
    },
  ];
  const more = MORE_FILTERS.filter((f) => (!f.costs || seeCosts) && (!f.lots || features.lots));
  const empty = Boolean(list.data) && !items.length && !q && !filter;
  const filterLabel = [...FILTERS, ...MORE_FILTERS].find((f) => f.id === filter)?.label;

  let body: React.ReactNode;
  if (list.isPending) body = <SkeletonList rows={8} />;
  else if (list.isError) body = <ErrorState onRetry={() => list.refetch()} />;
  else if (empty)
    body = (
      <EmptyCatalog
        canEdit={canEdit}
        canCreate={canCreate}
        onNew={() => setForm({ product: null })}
      />
    );
  else if (!items.length)
    body = (
      <EmptyState
        icon={<Search />}
        title={q ? `Nada coincide con “${q}”` : `Ningún producto en “${filterLabel}”`}
        body={q && filter ? `Buscaste dentro de “${filterLabel}”.` : undefined}
        action={
          filter ? (
            <Button variant="secondary" onClick={() => setFilter(null)}>
              {q ? "Buscar en todos" : "Ver todos los productos"}
            </Button>
          ) : undefined
        }
      />
    );
  else if (desktop) {
    // Con la ficha abierta quedan las columnas para elegir otro: lo demás está en la ficha.
    const full = !openId;
    body = (
      <div className="pui-table-wrap">
        <table
          aria-label="Productos"
          className="pui-table [&_td:first-child]:w-12 [&_td:first-child]:pr-0 [&_th:first-child]:pr-0"
        >
          <thead>
            <tr>
              <th>
                <Checkbox
                  label="Elegir todos"
                  checked={allChecked}
                  indeterminate={selected.size > 0 && !allChecked}
                  onChange={(v) => setSelected(v ? new Set(items.map((i) => i.id)) : new Set())}
                />
              </th>
              <th>Producto</th>
              <th>Stock</th>
              {full && seeCosts && <th className="is-num">Costo</th>}
              {full && seeCosts && (
                <th className="is-num" title="Ganancia sobre el costo">
                  Ganancia
                </th>
              )}
              <th className="is-num">Precio</th>
              {full && seeCosts && (
                <th className="is-num hidden min-[1200px]:table-cell">Plata en stock</th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr
                key={p.id}
                data-href
                tabIndex={0}
                aria-selected={openId === p.id}
                onClick={() => open(p.id)}
                onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open(p.id)}
                className="outline-offset-[-2px]"
              >
                <td>
                  <Checkbox
                    label={`Elegir ${p.name}`}
                    checked={selected.has(p.id)}
                    onChange={(v) => toggle(p.id, v)}
                  />
                </td>
                <td className="w-full max-w-0">
                  <span className="block truncate font-medium text-base">{p.name}</span>
                  <span className="block truncate text-texto-suave">
                    {[
                      p.barcodes[0] ?? (p.internalCode ? `código ${p.internalCode}` : null),
                      p.supplierName,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </td>
                <td className="whitespace-nowrap">
                  <StockChip p={p} />
                </td>
                {full && seeCosts && (
                  <td className="is-num text-texto-suave">
                    {p.costCents != null ? formatMoney(p.costCents) : "—"}
                  </td>
                )}
                {full && seeCosts && (
                  <td
                    className={cx(
                      "is-num",
                      p.marginBp != null && p.marginBp < 0
                        ? "font-semibold text-peligro"
                        : "text-texto-suave",
                    )}
                  >
                    {p.marginBp != null ? formatPercent(p.marginBp) : "—"}
                  </td>
                )}
                <td className="is-num text-base font-semibold">{formatMoney(p.priceCents)}</td>
                {full && seeCosts && (
                  <td className="is-num hidden text-texto-suave min-[1200px]:table-cell">
                    {p.stockValueCents ? formatMoney(p.stockValueCents) : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else {
    body = (
      <List card label="Productos">
        {items.map((p) => (
          <Row
            key={p.id}
            onClick={() => open(p.id)}
            title={p.name}
            detail={
              <span className="mt-1 flex flex-wrap gap-1">
                <StockChip p={p} />
                <ProductChips p={{ ...p, ageRestricted: false, fixedPrice: false }} />
              </span>
            }
            trailing={formatMoney(p.priceCents)}
            trailingDetail={p.saleUnit === "unit" ? undefined : "el kilo"}
          />
        ))}
      </List>
    );
  }

  const count = list.data?.total ?? 0;
  const main = (
    <>
      <PageHeader
        root
        title="Productos"
        detail={
          seeCosts && list.data?.stockValueCents != null && !empty ? (
            <>
              <output aria-label="Plata en stock" className="tnum font-semibold text-texto">
                {formatMoney(list.data.stockValueCents)}
              </output>{" "}
              en mercadería, a precio de costo
            </>
          ) : undefined
        }
        actions={
          <>
            <Menu
              label="Más acciones"
              variant="outline"
              items={actions}
              align={desktop ? "right" : "left"}
            />
            {canEdit && (
              <Button
                icon={<Plus aria-hidden />}
                variant={openId || empty ? "outline" : "primary"}
                onClick={() => setForm({ product: null })}
                aria-label="Nuevo producto"
              >
                {desktop ? "Nuevo producto" : "Nuevo"}
              </Button>
            )}
          </>
        }
      />
      {!empty && (
        <div className="flex flex-col gap-3">
          <SearchField
            label="Buscar productos"
            value={q}
            onChange={setQ}
            placeholder={
              catalogTotal
                ? `Buscar en ${plural(catalogTotal, "producto", "productos")}`
                : "Nombre o código"
            }
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="pui-chips">
              {FILTERS.map((f) => (
                <FilterChip key={f.label} active={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}
                </FilterChip>
              ))}
              <ChipSelect label="Más filtros" value={filter} options={more} onChange={setFilter} />
            </div>
            {(q || filter) && list.data && items.length > 0 && (
              <span role="status" className="text-sm text-texto-suave">
                {plural(count, "producto", "productos")}
              </span>
            )}
          </div>
        </div>
      )}
      {list.data?.offline && <OfflineBanner />}
      <div className="flex flex-col gap-3">
        {body}
        {count > items.length && items.length > 0 && (
          <p className="m-0 px-1 text-sm text-texto-suave">
            Se ven los primeros {items.length} de {count.toLocaleString("es-AR")}. Para encontrar
            otro, buscalo por nombre o código.
          </p>
        )}
      </div>
      {desktop && selected.size > 0 && (
        <section
          aria-label="Con lo elegido"
          className="sticky bottom-4 z-10 flex flex-wrap items-center gap-2 self-center rounded-card border border-borde bg-superficie py-2 pr-2 pl-5 shadow-flota"
        >
          <strong className="mr-2 font-semibold">
            {plural(selected.size, "elegido", "elegidos")}
          </strong>
          {canEdit && (
            <Button
              size="sm"
              variant="neutral"
              onClick={() => navigate(`/productos/precios?ids=${ids.join(",")}`)}
            >
              Cambiar precio
            </Button>
          )}
          {canEdit && (
            <Button size="sm" variant="neutral" onClick={() => setCatSheet(true)}>
              Cambiar categoría
            </Button>
          )}
          <Button
            size="sm"
            variant="neutral"
            onClick={() => navigate(`/productos/etiquetas?ids=${ids.join(",")}`)}
          >
            Etiquetas
          </Button>
          <Button
            size="sm"
            variant="neutral"
            onClick={() => navigate(`/compras/sugerido?ids=${ids.join(",")}`)}
          >
            Sumar al pedido
          </Button>
          <IconButton label="Quitar la selección" size="sm" onClick={() => setSelected(new Set())}>
            <X aria-hidden />
          </IconButton>
        </section>
      )}
    </>
  );

  return (
    <Page width="wide">
      <SplitView
        open={Boolean(openId)}
        columns="grid-cols-[minmax(0,1fr)_400px] min-[1440px]:grid-cols-[minmax(0,1fr)_460px]"
        list={main}
        detail={
          openId && (
            <DetailPanel pinned label="Ficha del producto" backLabel="Productos" onBack={close}>
              <ProductDetailView
                key={openId}
                initialAdjust={adjustNow}
                id={openId}
                onClose={close}
                onEdit={(p) => setForm({ product: p })}
              />
            </DetailPanel>
          )
        }
      />
      {form && (
        <ProductForm
          open
          product={form.product}
          onClose={() => setForm(null)}
          onSaved={(p) => {
            if (desktop) setSearch({ p: p.id });
            else
              toast({
                text: `Guardado: ${p.name}`,
                action: { label: "Ver", run: () => navigate(`/productos/${p.id}`) },
                ms: 5000,
              });
          }}
        />
      )}
      <ChangeCategory ids={ids} open={catSheet} onClose={() => setCatSheet(false)} />
    </Page>
  );
}
