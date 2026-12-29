import { formatMoney } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { api } from "../../data/api";
import { Button, LinkButton } from "../../ui/Button";
import { Ean13 } from "../../ui/Ean13";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";

type Item = {
  id: string;
  name: string;
  plu: string;
  code: string;
  priceCents: number;
  saleUnit: string;
  category: string | null;
};

/**
 * Planilla de códigos: una hoja con el código interno de cada producto sin código de barras,
 * para escanearlo con la pistola (pan, fiambres, huevos sueltos).
 */
export function CodeSheetPage() {
  const q = useQuery({ queryKey: ["code-sheet"], queryFn: () => api<Item[]>("/api/labels/codes") });
  return (
    <Page className="print:max-w-none print:p-0">
      <PageHeader
        title="Planilla de códigos"
        back={{ label: "Volver a Productos", to: "/productos" }}
        detail="Lo que no tiene código de barras, con su código interno (empieza con 2). Pegala cerca de la caja."
        actions={
          <>
            <LinkButton
              variant="outline"
              href="/api/labels/codes.pdf"
              target="_blank"
              rel="noreferrer"
              icon={<Download aria-hidden />}
            >
              Descargar PDF
            </LinkButton>
            <Button
              icon={<Printer aria-hidden />}
              onClick={() => window.print()}
              disabled={!q.data?.length}
            >
              Imprimir
            </Button>
          </>
        }
      />
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState
          title="Todos tus productos tienen código de barras"
          body="Cuando cargues pesables o productos sin código, aparecen acá."
        />
      ) : (
        <section
          className="a4-sheet grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-1"
          aria-label="Planilla"
        >
          {q.data.map((i) => (
            <div
              key={i.id}
              className="flex break-inside-avoid flex-col gap-1 rounded-ui border border-borde bg-white p-3 text-black"
            >
              <span className="truncate text-sm font-semibold">{i.name}</span>
              <span className="text-xs">
                {formatMoney(i.priceCents)}
                {i.saleUnit === "kg" ? " / kg" : ""} · PLU {i.plu}
              </span>
              <Ean13 code={i.code} className="h-16 w-full" />
            </div>
          ))}
        </section>
      )}
    </Page>
  );
}
