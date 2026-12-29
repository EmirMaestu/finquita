import {
  closingLines,
  formatDate,
  formatMoney,
  formatTime,
  METHOD_LABEL,
  type PaymentMethodCode,
  type ShiftSummary,
  shiftName,
  toDateStr,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Wallet } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useMe } from "../../app/session";
import { api } from "../../data/api";
import { useSettings } from "../../data/settings";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { List, Row } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { Segmented } from "../../ui/Segmented";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { useWide } from "../../ui/useMedia";
import { ClosingReceipt } from "./ClosingReceipt";

type ShiftRow = {
  id: string;
  status: "open" | "closed";
  openedAt: string;
  closedAt: string | null;
  memberName: string;
  salesCents: number;
  differenceCents: number | null;
  countedCashCents: number | null;
};

type ShiftDetail = {
  shift: ShiftRow & {
    registerName: string;
    expectedCashCents: number | null;
    leftFloatCents: number | null;
    withdrawnCents: number | null;
    closeNote: string | null;
  };
  summary: ShiftSummary;
};

function Receipt({ id }: { id: string }) {
  const me = useMe();
  const settings = useSettings();
  const q = useQuery({
    queryKey: ["shift-detail", id],
    queryFn: () => api<ShiftDetail>(`/api/shifts/${id}`),
  });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const { shift: s, summary } = q.data;
  if (s.status === "open")
    return (
      <EmptyState
        small
        icon={<Wallet />}
        title="El turno sigue abierto"
        body="El comprobante aparece al cerrar la caja."
      />
    );
  const lines = closingLines(
    {
      business: me?.business ?? { name: "Mostrador" },
      registerName: s.registerName,
      shiftLabel: shiftName(new Date(s.openedAt)),
      cashier: s.memberName,
      openedAt: new Date(s.openedAt),
      closedAt: new Date(s.closedAt ?? s.openedAt),
      lines: summary.lines,
      expectedCashCents: s.expectedCashCents ?? summary.expectedCashCents,
      countedCashCents: s.countedCashCents ?? 0,
      differenceCents: s.differenceCents ?? 0,
      byMethod: (Object.keys(METHOD_LABEL) as PaymentMethodCode[])
        .filter((m) => summary.byMethod[m].count > 0)
        .map((m) => ({
          label: METHOD_LABEL[m],
          amountCents: summary.byMethod[m].amountCents,
          count: summary.byMethod[m].count,
        })),
      salesCents: summary.salesCents,
      leftFloatCents: s.leftFloatCents ?? 0,
      withdrawnCents: s.withdrawnCents ?? 0,
      note: s.closeNote,
    },
    settings.tickets.width,
  );
  return <ClosingReceipt lines={lines} />;
}

/** Lo que faltó o sobró al contar, con palabra además del color. */
function Difference({ cents }: { cents: number }) {
  if (!cents) return <>Dio justo</>;
  return (
    <span className={cx("font-semibold", cents < 0 ? "text-peligro" : "text-exito")}>
      {cents < 0 ? "Faltan" : "Sobran"} {formatMoney(Math.abs(cents))}
    </span>
  );
}

/** Historial de cierres: por fecha, con turno, cajero, ventas y diferencia en color. */
export function ClosingsPage() {
  const navigate = useNavigate();
  const can = useCan("shift");
  const [daily, setDaily] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const wide = useWide();
  const q = useQuery({
    queryKey: ["closings"],
    queryFn: () => api<ShiftRow[]>("/api/shifts?limit=60"),
  });
  if (!can) return <NoPermissionFor perm="shift" />;
  const rows = q.data ?? [];
  // Día completo: suma los turnos de cada fecha.
  const days = Object.values(
    rows.reduce<
      Record<string, { date: string; salesCents: number; differenceCents: number; shifts: number }>
    >((acc, r) => {
      const d = toDateStr(new Date(r.openedAt));
      const cur = acc[d] ?? { date: d, salesCents: 0, differenceCents: 0, shifts: 0 };
      cur.salesCents += r.salesCents;
      cur.differenceCents += r.differenceCents ?? 0;
      cur.shifts++;
      acc[d] = cur;
      return acc;
    }, {}),
  );
  return (
    <Page>
      <PageHeader
        title="Historial de cierres"
        back={{ label: "Volver a Caja", to: "/caja" }}
        actions={
          <Segmented
            label="Agrupar"
            options={[
              { id: "shift", label: "Por turno" },
              { id: "day", label: "Día completo" },
            ]}
            value={daily ? "day" : "shift"}
            onChange={(v) => setDaily(v === "day")}
          />
        }
      />
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState
          message="El historial de cierres necesita internet."
          onRetry={() => q.refetch()}
        />
      ) : !rows.length ? (
        <EmptyState
          title="Todavía no hay cierres"
          body="El comprobante de cada turno cerrado aparece acá."
          action={<Button onClick={() => navigate("/caja")}>Ir a Caja</Button>}
        />
      ) : (
        <div
          className={cx(
            "grid items-start gap-5",
            open && !daily && "xl:grid-cols-[minmax(0,1fr)_420px]",
          )}
        >
          <List
            card
            aria-label="Cierres"
            // En el celular, el comprobante va solo, con "volver" (antes quedaba abajo de todo).
            className={cx(!wide && open && !daily && "hidden")}
          >
            {daily
              ? days.map((d) => (
                  <Row
                    key={d.date}
                    title={formatDate(d.date)}
                    detail={d.shifts === 1 ? "1 turno" : `${d.shifts} turnos`}
                    trailing={formatMoney(d.salesCents)}
                    trailingDetail={<Difference cents={d.differenceCents} />}
                  />
                ))
              : rows.map((r) => (
                  <Row
                    key={r.id}
                    onClick={() => setOpen(r.id)}
                    selected={open === r.id}
                    title={`${formatDate(new Date(r.openedAt))} · ${shiftName(new Date(r.openedAt))}`}
                    detail={`${r.memberName} · ${formatTime(new Date(r.openedAt))}${
                      r.closedAt ? ` a ${formatTime(new Date(r.closedAt))}` : ""
                    }`}
                    trailing={formatMoney(r.salesCents)}
                    trailingDetail={
                      r.status === "open" ? (
                        <Chip tone="ok">Abierto</Chip>
                      ) : (
                        <Difference cents={r.differenceCents ?? 0} />
                      )
                    }
                  />
                ))}
          </List>
          {open && !daily && (
            <aside aria-label="Comprobante" className="pui-card pui-card--flush xl:sticky xl:top-6">
              {!wide && (
                <Button
                  variant="ghost"
                  className="m-2"
                  icon={<ChevronLeft aria-hidden />}
                  onClick={() => setOpen(null)}
                >
                  Cierres
                </Button>
              )}
              <Receipt key={open} id={open} />
            </aside>
          )}
        </div>
      )}
    </Page>
  );
}
