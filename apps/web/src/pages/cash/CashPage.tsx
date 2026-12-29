import {
  formatMoney,
  formatTime,
  METHOD_LABEL,
  MOVE_LABEL,
  type PaymentMethodCode,
  shiftName,
  shiftTooLong,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  type LucideIcon,
  ReceiptText,
  ShoppingCart,
  Truck,
  Undo2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { loadShiftView } from "../../cash/local";
import { OtherShiftNotice } from "../../cash/OtherShiftNotice";
import { useRegister } from "../../cash/useRegister";
import { syncEngine } from "../../sync";
import { useSyncStatus } from "../../sync/status";
import { type BubbleTone, IconBubble } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { Key } from "../../ui/Key";
import { Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, ErrorState, OfflineBanner, Skeleton } from "../../ui/States";
import { MovementSheet } from "./MovementSheet";
import { OpenShift } from "./OpenShift";

function elapsed(from: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 60_000));
  return `${Math.floor(min / 60)} h ${min % 60}`;
}

function signed(cents: number, first: boolean) {
  if (first) return formatMoney(cents);
  return `${cents < 0 ? "−" : "+"} ${formatMoney(Math.abs(cents))}`;
}

/** Caja: abrir turno o turno en curso con el efectivo esperado y sus movimientos. */
export function CashPage() {
  const can = useCan("shift");
  const { layout } = useViewport();
  const desktop = layout === "desktop" || layout === "wide";
  const navigate = useNavigate();
  const reg = useRegister();
  const { version } = useSyncStatus();
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [filter, setFilter] = useState<"all" | "cash" | "manual">("all");
  const shift = reg.shift;
  // Desde Inicio › "Registrar gasto" se llega con la hoja del gasto abierta.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("gasto") === "1" && shift) {
      setSheet("expense");
      setParams({}, { replace: true });
    }
  }, [params, setParams, shift]);
  const view = useQuery({
    queryKey: ["shift-view", shift?.id, version],
    placeholderData: (prev) => prev,
    queryFn: () => (shift ? loadShiftView(shift) : null),
    enabled: Boolean(shift),
  });
  // F9 abre retiro o gasto.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F9" && shift) {
        e.preventDefault();
        setSheet("withdrawal");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [shift]);

  if (!can) return <NoPermissionFor perm="shift" />;
  if (!reg.ready) return <Skeleton className="m-4 h-64 rounded-card lg:m-10" />;
  if (!reg.registerId)
    return (
      <ErrorState
        message={
          navigator.onLine
            ? "Todavía no bajó la configuración de las cajas."
            : "Sin conexión: la configuración de las cajas baja al volver internet."
        }
        onRetry={() => void syncEngine().kick()}
      />
    );
  if (!shift) {
    return (
      <Page>
        <OpenShift registerId={reg.registerId} registerName={reg.registerName} />
      </Page>
    );
  }

  const v = view.data;
  const moves = (v?.moves ?? []).filter((m) =>
    filter === "cash"
      ? m.method === "cash"
      : filter === "manual"
        ? !["sale", "refund", "void"].includes(m.kind)
        : true,
  );
  const methods = (Object.keys(METHOD_LABEL) as PaymentMethodCode[]).filter(
    (m) =>
      (v?.summary.byMethod[m].count ?? 0) > 0 || (v?.summary.byMethod[m].amountCents ?? 0) !== 0,
  );

  // Los renglones de la cuenta pueden repetir texto (dos gastos iguales).
  const lines = (v?.summary.lines ?? []).map((l, n) => ({ ...l, key: `${n}:${l.label}` }));
  const summary = (
    <div className="flex flex-col gap-4">
      <Card label="Efectivo esperado" tone="dark">
        <div>
          <div className="text-texto-medio">Efectivo esperado en el cajón</div>
          {v ? (
            <div className="pui-money pui-money--hero mt-1">
              {formatMoney(v.summary.expectedCashCents)}
            </div>
          ) : (
            <Skeleton className="my-2 h-12 w-48" />
          )}
        </div>
        <dl className="pui-dl">
          {lines.map((l, i) => (
            <div key={l.key}>
              <dt>{l.label}</dt>
              <dd className="tnum">{signed(l.amountCents, i === 0)}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card title="Por medio de pago" className="gap-2">
        {methods.length === 0 && (
          <p className="text-texto-suave">Todavía no hay ventas en este turno.</p>
        )}
        <dl className="pui-dl">
          {methods.map((m) => (
            <div key={m}>
              <dt>
                <span className="text-texto">{METHOD_LABEL[m]}</span> ·{" "}
                {v?.summary.byMethod[m].count} op.
              </dt>
              <dd className="tnum">{formatMoney(v?.summary.byMethod[m].amountCents ?? 0)}</dd>
            </div>
          ))}
          <div className="pui-dl__total">
            <dt>Ventas del turno</dt>
            <dd className="tnum">{formatMoney(v?.summary.salesCents ?? 0)}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );

  const list = (
    <Card
      flush
      label="Movimientos"
      className={cx("min-h-0", desktop && "h-full")}
      title={
        <span className="flex items-center gap-2">
          Movimientos
          <span className="pui-count">{v?.moves.length ?? 0}</span>
        </span>
      }
    >
      {/* Los filtros aparecen cuando hay algo que filtrar. */}
      {(v?.moves.length ?? 0) > 0 && (
        <div className="pui-chips pui-chips--scroll shrink-0 px-4 pb-3 sm:px-5">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
            Todos
          </FilterChip>
          <FilterChip active={filter === "cash"} onClick={() => setFilter("cash")}>
            Solo efectivo
          </FilterChip>
          <FilterChip active={filter === "manual"} onClick={() => setFilter("manual")}>
            Manuales
          </FilterChip>
        </div>
      )}
      {v && moves.length === 0 ? (
        <EmptyState
          small
          icon={<ArrowLeftRight />}
          title="Sin movimientos todavía"
          body="Las ventas y lo que entre o salga del cajón aparece acá."
        />
      ) : (
        <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto border-t border-borde p-2">
          {moves.map((m) => {
            const [Icon, tone] = moveIcon(m.kind, m.amountCents);
            const extra = [
              m.reason,
              m.authorizedByName && `autorizó ${m.authorizedByName}`,
              m.source === "local" && "sin sincronizar",
            ].filter(Boolean);
            return (
              <Row
                key={m.id}
                dense
                leading={<IconBubble icon={Icon} tone={tone} />}
                title={MOVE_LABEL[m.kind]}
                detail={[formatTime(new Date(m.at)), METHOD_LABEL[m.method], ...extra].join(" · ")}
                trailing={
                  <span className={m.amountCents < 0 ? "text-peligro" : undefined}>
                    {signed(m.amountCents, false)}
                  </span>
                }
              />
            );
          })}
        </ul>
      )}
    </Card>
  );

  return (
    <Page className={desktop ? "h-full" : undefined}>
      <PageHeader
        title={`${reg.registerName} · ${shiftName(new Date(shift.openedAt))}`}
        detail={
          <>
            {reg.cashierName ? `${reg.cashierName} · ` : ""}Abierto{" "}
            {formatTime(new Date(shift.openedAt))} · {elapsed(shift.openedAt)}
          </>
        }
        actions={
          desktop && (
            <>
              <Button variant="ghost" onClick={() => navigate("/caja/historial")}>
                Cierres
              </Button>
              {/* En la compu, F8 y Enter llevan del mostrador al cierre (ronda 3). */}
              <Button autoFocus onClick={() => navigate("/caja/cierre")}>
                Arqueo y cierre <Key>Enter</Key>
              </Button>
            </>
          )
        }
      />
      <OtherShiftNotice />
      {v?.offline && (
        <OfflineBanner>
          Sin conexión: lo de otros dispositivos se ve al volver internet. Lo tuyo ya está sumado.
        </OfflineBanner>
      )}
      {shiftTooLong(new Date(shift.openedAt)) && (
        <Notice tone="warn" role="alert">
          Este turno está abierto hace más de 14 horas. ¿Te olvidaste de cerrar?
        </Notice>
      )}
      {view.isError && <ErrorState onRetry={() => view.refetch()} />}
      {desktop ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px] gap-5">
          <div className="flex min-h-0 flex-col gap-5">
            <MoveActions onPick={setSheet} />
            {list}
          </div>
          <div className="min-h-0 overflow-y-auto rounded-card">{summary}</div>
        </div>
      ) : (
        <>
          <MoveActions onPick={setSheet} />
          {summary}
          <Button size="xl" onClick={() => navigate("/caja/cierre")}>
            Arqueo y cierre
          </Button>
          {list}
          {/* En el celular, los cierres anteriores al final: es lo que menos se usa. */}
          <Button variant="ghost" onClick={() => navigate("/caja/historial")}>
            Cierres anteriores
          </Button>
        </>
      )}
      {sheet && (
        <MovementSheet
          open
          initialKind={sheet}
          onClose={() => setSheet(null)}
          shiftId={shift.id}
          expectedCashCents={v?.summary.expectedCashCents ?? 0}
          registerName={reg.registerName}
        />
      )}
    </Page>
  );
}

type SheetKind = "withdrawal" | "expense" | "income" | "supplier_payment";

/** Lo que entra o sale del cajón a mano: un toque y se abre la hoja. */
function MoveActions({ onPick }: { onPick: (k: SheetKind) => void }) {
  const items: [SheetKind, string, LucideIcon, string?][] = [
    ["withdrawal", "Retiro", ArrowUpRight, "F9"],
    ["expense", "Gasto", ReceiptText],
    ["income", "Ingreso", ArrowDownLeft],
    ["supplier_payment", "Pago a proveedor", Truck],
  ];
  return (
    <div className="grid shrink-0 grid-cols-4 gap-2 lg:flex lg:gap-6">
      {items.map(([kind, label, Icon, key]) => (
        <button key={kind} type="button" onClick={() => onPick(kind)} className="pui-action">
          <span className="pui-action__icon">
            <Icon aria-hidden />
          </span>
          <span>
            {label}
            {key && <Key className="ml-1.5">{key}</Key>}
          </span>
        </button>
      ))}
    </div>
  );
}

function moveIcon(kind: keyof typeof MOVE_LABEL, cents: number): [LucideIcon, BubbleTone] {
  if (kind === "sale") return [ShoppingCart, "marca"];
  if (kind === "refund" || kind === "void") return [Undo2, "peligro"];
  if (kind === "expense") return [ReceiptText, "neutro"];
  if (kind === "supplier_payment") return [Truck, "neutro"];
  return cents < 0 ? [ArrowUpRight, "neutro"] : [ArrowDownLeft, "ok"];
}
