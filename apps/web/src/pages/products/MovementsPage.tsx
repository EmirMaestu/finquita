import { formatDate, formatMoney, formatQty, formatTime } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useGrant } from "../../app/session";
import { api } from "../../data/api";
import { ADJUST_REASONS } from "../../data/stock";
import { useSyncStatus } from "../../sync/status";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip, FilterChip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { List, Row } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";

type Move = {
  id: string;
  kind: string;
  qty: number;
  resultingQty: number | null;
  reason: string | null;
  note: string | null;
  status: "applied" | "pending" | "rejected";
  productName: string;
  saleUnit: "unit" | "kg" | "100g";
  memberName: string | null;
  createdAt: string;
  refType: string | null;
  valueCents?: number;
};

const KIND_LABEL: Record<string, string> = {
  sale: "Venta",
  return: "Devolución",
  receipt: "Recepción",
  adjustment: "Ajuste",
  waste: "Merma",
  count: "Conteo",
  void: "Anulación",
};

const KINDS = ["sale", "receipt", "adjustment", "waste", "return", "count"] as const;

/** Movimientos de stock, general; y los ajustes del repositor para aprobar. */
export function MovementsPage() {
  const wide = useWide();
  const qc = useQueryClient();
  const canApprove = useGrant("adjust_stock") === "allow";
  const { version } = useSyncStatus();
  const [kind, setKind] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["movements", kind, version],
    queryFn: () => api<Move[]>(`/api/stock/movements?limit=200${kind ? `&kind=${kind}` : ""}`),
    placeholderData: (p) => p,
  });
  const pending = useQuery({
    queryKey: ["pending", version],
    queryFn: () => api<Move[]>("/api/stock/pending"),
    enabled: canApprove,
  });
  const approveAll = useMutation({
    onError: (e) =>
      toast({
        text: e instanceof Error ? e.message : "No se pudo. Probá de nuevo.",
        tone: "error",
      }),
    mutationFn: async () => {
      for (const m of pending.data ?? [])
        await api(`/api/stock/movements/${m.id}/review`, { body: { approve: true } });
    },
    onSettled: () =>
      qc
        .invalidateQueries({ queryKey: ["pending"] })
        .then(() => qc.invalidateQueries({ queryKey: ["movements"] })),
  });
  const review = useMutation({
    onError: (e) =>
      toast({
        text: e instanceof Error ? e.message : "No se pudo. Probá de nuevo.",
        tone: "error",
      }),
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) =>
      api(`/api/stock/movements/${id}/review`, { body: { approve } }),
    onSuccess: () =>
      qc
        .invalidateQueries({ queryKey: ["pending"] })
        .then(() => qc.invalidateQueries({ queryKey: ["movements"] })),
  });
  const qty = (m: Move) =>
    `${m.qty > 0 ? "+" : "−"}${formatQty(Math.abs(m.qty), m.saleUnit === "unit" ? "unit" : "kg")}`;
  const left = (m: Move) =>
    m.resultingQty !== null
      ? formatQty(m.resultingQty, m.saleUnit === "unit" ? "unit" : "kg")
      : "—";
  const when = (m: Move) =>
    `${formatDate(new Date(m.createdAt)).slice(0, 5)} ${formatTime(new Date(m.createdAt))}`;
  const who = (m: Move) =>
    [
      m.reason ? (ADJUST_REASONS[m.reason as keyof typeof ADJUST_REASONS] ?? m.reason) : null,
      m.memberName,
    ]
      .filter(Boolean)
      .join(" · ");
  const chip = (m: Move) => (
    <Chip tone={m.status === "pending" ? "alerta" : m.status === "rejected" ? "peligro" : "neutro"}>
      {KIND_LABEL[m.kind] ?? m.kind}
      {m.status === "pending" ? " · para aprobar" : m.status === "rejected" ? " · rechazado" : ""}
    </Chip>
  );
  // El valor lo manda la API solo a quien puede ver costos.
  const showValue = list.data?.some((m) => m.valueCents !== undefined);
  return (
    <Page>
      <PageHeader
        title="Movimientos de stock"
        back={{ label: "Volver a Productos", to: "/productos" }}
      />
      {canApprove && (pending.data?.length ?? 0) > 0 && (
        <Card
          flush
          label="Para aprobar"
          title={
            pending.data?.length === 1
              ? "1 ajuste para aprobar"
              : `${pending.data?.length} ajustes para aprobar`
          }
          detail="El stock cambia recién cuando los aprobás."
          action={
            /* Una sola primaria: "Aprobar todo"; por fila, secundarias. */
            <Button
              busy={approveAll.isPending}
              busyLabel="Aprobando…"
              onClick={async () => {
                const n = pending.data?.length ?? 0;
                const ok = await askConfirm({
                  title: n === 1 ? "¿Aprobar el ajuste?" : `¿Aprobar los ${n} ajustes?`,
                  body: "Cambian el stock y no se deshace.",
                  confirm: "Aprobar",
                });
                if (ok) approveAll.mutate();
              }}
            >
              Aprobar todo
            </Button>
          }
        >
          <List divided className="border-t border-borde px-2">
            {pending.data?.map((m) => (
              <Row
                key={m.id}
                title={m.productName}
                detail={[
                  m.memberName,
                  ADJUST_REASONS[m.reason as keyof typeof ADJUST_REASONS] ?? m.reason,
                  m.note,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={
                  <span className={m.qty < 0 ? "text-peligro" : "text-exito"}>{qty(m)}</span>
                }
                actions={
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Rechazar el ajuste de ${m.productName}`}
                      onClick={() => review.mutate({ id: m.id, approve: false })}
                    >
                      Rechazar
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Aprobar el ajuste de ${m.productName}`}
                      onClick={() => review.mutate({ id: m.id, approve: true })}
                    >
                      Aprobar
                    </Button>
                  </>
                }
              />
            ))}
          </List>
        </Card>
      )}
      <div className="pui-chips -mx-4 flex-nowrap overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 *:shrink-0">
        <FilterChip active={!kind} onClick={() => setKind(null)}>
          Todos
        </FilterChip>
        {KINDS.map((k) => (
          <FilterChip key={k} active={kind === k} onClick={() => setKind(k)}>
            {KIND_LABEL[k]}
          </FilterChip>
        ))}
      </div>
      {list.isPending ? (
        <SkeletonList />
      ) : list.isError ? (
        <ErrorState message="Los movimientos se ven con conexión." onRetry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState
          title={kind ? `Sin movimientos de ${KIND_LABEL[kind]?.toLowerCase()}` : "Sin movimientos"}
          body="Cada venta, recepción o ajuste queda anotado acá."
        />
      ) : wide ? (
        <div className="pui-table-wrap">
          <table className="pui-table" aria-label="Movimientos">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Producto</th>
                <th>Tipo</th>
                <th className="is-num">Cantidad</th>
                <th className="is-num">Quedó</th>
                {showValue && <th className="is-num">Valor</th>}
              </tr>
            </thead>
            <tbody>
              {list.data.map((m) => (
                <tr key={m.id}>
                  <td className="tnum whitespace-nowrap text-texto-suave">{when(m)}</td>
                  <td>
                    {m.productName}
                    {who(m) && <span className="block text-sm text-texto-suave">{who(m)}</span>}
                  </td>
                  <td>{chip(m)}</td>
                  <td
                    className={cx(
                      "is-num font-semibold",
                      m.qty < 0 ? "text-peligro" : "text-exito",
                    )}
                  >
                    {qty(m)}
                  </td>
                  <td className="is-num text-texto-suave">{left(m)}</td>
                  {showValue && (
                    <td className="is-num text-texto-suave">
                      {m.valueCents !== undefined ? formatMoney(m.valueCents) : "—"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <List card label="Movimientos">
          {list.data.map((m) => (
            <Row
              key={m.id}
              title={m.productName}
              detail={
                <>
                  {[KIND_LABEL[m.kind] ?? m.kind, when(m), who(m)].filter(Boolean).join(" · ")}
                  {m.status !== "applied" && (
                    <span
                      className={cx(
                        "block font-semibold",
                        m.status === "pending" ? "text-alerta" : "text-peligro",
                      )}
                    >
                      {m.status === "pending" ? "Para aprobar" : "Rechazado"}
                    </span>
                  )}
                </>
              }
              trailing={<span className={m.qty < 0 ? "text-peligro" : "text-exito"}>{qty(m)}</span>}
              trailingDetail={m.resultingQty !== null ? `Quedó ${left(m)}` : undefined}
            />
          ))}
        </List>
      )}
    </Page>
  );
}
