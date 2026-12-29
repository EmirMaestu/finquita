import {
  contentFromName,
  formatMoney,
  internalBarcode,
  plural,
  todayAR,
  unitPriceCents,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { fetchProducts, type ProductItem } from "../../data/products";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { Ean13 } from "../../ui/Ean13";
import { Toggle } from "../../ui/Field";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";

type Template = "chica" | "mediana" | "grande";
const TEMPLATES: Record<Template, { label: string; cols: string; price: string; name: string }> = {
  chica: { label: "Chica · 24 por hoja", cols: "grid-cols-3", price: "text-2xl", name: "text-xs" },
  mediana: {
    label: "Mediana · 12 por hoja",
    cols: "grid-cols-2",
    price: "text-4xl",
    name: "text-sm",
  },
  grande: {
    label: "Grande · 4 por hoja",
    cols: "grid-cols-1 sm:grid-cols-2",
    price: "text-6xl",
    name: "text-lg",
  },
};

function Label({
  p,
  t,
  showCode,
  showUnit,
}: {
  p: ProductItem;
  t: Template;
  showCode: boolean;
  showUnit: boolean;
}) {
  const tpl = TEMPLATES[t];
  const content = p.saleUnit === "kg" ? null : contentFromName(p.name);
  const code = p.barcodes[0] ?? (p.internalCode ? internalBarcode(p.internalCode) : null);
  return (
    <div
      className={cx(
        "flex break-inside-avoid flex-col justify-between gap-1 rounded-ui border-2 border-black bg-white p-3 text-black",
        t === "grande" ? "min-h-64" : "min-h-32",
      )}
    >
      <span className={cx("font-semibold leading-tight", tpl.name)}>{p.name}</span>
      <span className={cx("tnum font-bold tracking-[-.02em] leading-none", tpl.price)}>
        {formatMoney(p.priceCents)}
        {p.saleUnit === "kg" && <span className="text-base font-semibold"> / kg</span>}
      </span>
      <div className="flex items-end justify-between gap-2">
        {showUnit && content && (
          <span className="text-xs">
            {formatMoney(unitPriceCents(p.priceCents, content))} /{" "}
            {content.unit === "kg" ? "kg" : "litro"}
          </span>
        )}
        {showCode && code && <Ean13 code={code} height={28} className="ml-auto h-9 w-28" />}
      </div>
    </div>
  );
}

/** Etiquetas de góndola: productos elegidos o los que cambiaron hoy, en A4. */
export function ShelfLabelsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const ids = params.get("ids");
  const [source, setSource] = useState<"ids" | "today">(ids ? "ids" : "today");
  const [template, setTemplate] = useState<Template>("chica");
  const [showCode, setShowCode] = useState(true);
  const [showUnit, setShowUnit] = useState(true);
  const q = useQuery({
    queryKey: ["labels", source, ids],
    queryFn: () =>
      fetchProducts({
        limit: 500,
        ...(source === "ids" && ids ? { ids } : { priceChangedSince: todayAR() }),
      }),
  });
  return (
    <Page className="print:max-w-none print:p-0">
      <PageHeader
        title="Etiquetas de góndola"
        back={{ label: "Volver a Productos", to: "/productos" }}
        actions={
          <Button
            icon={<Printer aria-hidden />}
            onClick={() => window.print()}
            disabled={!q.data?.items.length}
          >
            {q.data?.items.length
              ? `Imprimir ${plural(q.data.items.length, "etiqueta", "etiquetas")}`
              : "Imprimir"}
          </Button>
        }
      />
      <Card label="Cómo se imprimen" className="gap-5 print:hidden">
        <div className="grid gap-5 lg:grid-cols-[auto_1fr] lg:gap-10">
          <fieldset className="pui-field m-0 border-0 p-0">
            <legend className="pui-field__label mb-2">Qué productos</legend>
            <div className="pui-chips">
              {ids && (
                <FilterChip active={source === "ids"} onClick={() => setSource("ids")}>
                  Los elegidos
                </FilterChip>
              )}
              <FilterChip active={source === "today"} onClick={() => setSource("today")}>
                Los que cambiaron hoy
              </FilterChip>
            </div>
          </fieldset>
          <fieldset className="pui-field m-0 border-0 p-0">
            <legend className="pui-field__label mb-2">Tamaño</legend>
            <div className="pui-chips">
              {(Object.keys(TEMPLATES) as Template[]).map((t) => (
                <FilterChip key={t} active={template === t} onClick={() => setTemplate(t)}>
                  {TEMPLATES[t].label}
                </FilterChip>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="grid gap-x-10 sm:max-w-xl sm:grid-cols-2">
          <Toggle label="Código de barras" checked={showCode} onChange={setShowCode} />
          <Toggle label="Precio por kilo o litro" checked={showUnit} onChange={setShowUnit} />
        </div>
      </Card>
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data?.items.length ? (
        <EmptyState
          title={source === "today" ? "Hoy no cambió ningún precio" : "No hay productos elegidos"}
          body="Elegí productos en la lista y tocá Etiquetas."
          action={
            source === "today" ? (
              <Button variant="secondary" onClick={() => navigate("/productos")}>
                Elegir en la lista
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setSource("today")}>
                Los que cambiaron hoy
              </Button>
            )
          }
        />
      ) : (
        <section
          className={cx("a4-sheet grid gap-2", TEMPLATES[template].cols)}
          aria-label="Vista previa A4"
        >
          {q.data.items.map((p) => (
            <Label key={p.id} p={p} t={template} showCode={showCode} showUnit={showUnit} />
          ))}
        </section>
      )}
    </Page>
  );
}
