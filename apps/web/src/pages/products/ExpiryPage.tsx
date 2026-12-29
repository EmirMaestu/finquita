import { formatDate, formatQty } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
import { useNavigate } from "react-router";
import { useGrant } from "../../app/session";
import { api } from "../../data/api";
import { Button } from "../../ui/Button";
import { SectionHead } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { List, Row } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";

type Lot = {
  id: string;
  productId: string;
  productName: string;
  code: string | null;
  expiresOn: string;
  qtyRemaining: number;
  saleUnit: "unit" | "kg" | "100g";
  expired: boolean;
};

/** Vencimientos por fecha: vencidos, en 7 días y en 30 días, con acciones. */
export function ExpiryPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const canRemove = useGrant("adjust_stock") === "allow";
  const q = useQuery({ queryKey: ["lots"], queryFn: () => api<Lot[]>("/api/lots?within=30") });
  const remove = useMutation({
    onError: (e) =>
      toast({
        text: e instanceof Error ? e.message : "No se pudo. Probá de nuevo.",
        tone: "error",
      }),
    mutationFn: (a: { id: string; action: "waste" | "supplier" }) =>
      api(`/api/lots/${a.id}/remove`, { body: { action: a.action } }),
    onSuccess: async (_r, a) => {
      toast({ text: a.action === "waste" ? "Dado de baja como merma" : "Devuelto al proveedor" });
      await qc.invalidateQueries({ queryKey: ["lots"] });
    },
  });
  const takeOut = async (l: Lot, action: "waste" | "supplier") => {
    const ok = await askConfirm(
      action === "waste"
        ? {
            title: `¿Dar de baja ${l.productName} como merma?`,
            body: "Sale del stock y no se deshace.",
            confirm: "Dar de baja",
            danger: true,
          }
        : {
            title: `¿Devolver ${l.productName} al proveedor?`,
            body: "Sale del stock y no se deshace.",
            confirm: "Devolver",
          },
    );
    if (ok) remove.mutate({ id: l.id, action });
  };
  const days = (d: string) =>
    Math.round((new Date(`${d}T12:00:00-03:00`).getTime() - Date.now()) / 86_400_000);
  const groups: [string, (l: Lot) => boolean][] = [
    ["Vencidos", (l) => l.expired],
    ["En 7 días", (l) => !l.expired && days(l.expiresOn) <= 7],
    ["En 30 días", (l) => !l.expired && days(l.expiresOn) > 7],
  ];
  return (
    <Page width="list">
      <PageHeader
        title="Vencimientos"
        back={{ label: "Volver a Productos", to: "/productos" }}
        detail="Lo que ya venció y lo que vence en los próximos 30 días"
      />
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="Nada vence en los próximos 30 días"
          body="Cuando cargues un lote con vencimiento en una recepción, aparece acá."
        />
      ) : (
        groups.map(([title, fn]) => {
          const list = q.data.filter(fn);
          if (!list.length) return null;
          return (
            <section key={title} aria-label={title} className="flex flex-col gap-3">
              <SectionHead title={`${title} · ${list.length}`} />
              <List card>
                {list.map((l) => (
                  <Row
                    key={l.id}
                    title={l.productName}
                    detail={`${l.code ? `Lote ${l.code} · ` : ""}${formatQty(l.qtyRemaining, l.saleUnit === "unit" ? "unit" : "kg")}`}
                    trailing={
                      <Chip tone={l.expired ? "peligro" : "alerta"}>
                        {l.expired
                          ? `Venció ${formatDate(l.expiresOn).slice(0, 5)}`
                          : `Vence ${formatDate(l.expiresOn).slice(0, 5)}`}
                      </Chip>
                    }
                    below={
                      <div className="flex flex-wrap gap-2 px-4 pb-4">
                        {!l.expired && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              navigate(`/productos/promociones?producto=${l.productId}`)
                            }
                          >
                            Poner en oferta
                          </Button>
                        )}
                        {canRemove && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => takeOut(l, "supplier")}
                            >
                              Devolver
                            </Button>
                            <Button
                              size="sm"
                              variant="danger-soft"
                              onClick={() => takeOut(l, "waste")}
                            >
                              Dar de baja como merma
                            </Button>
                          </>
                        )}
                      </div>
                    }
                  />
                ))}
              </List>
            </section>
          );
        })
      )}
    </Page>
  );
}
