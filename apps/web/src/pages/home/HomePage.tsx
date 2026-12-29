import {
  formatMoney,
  formatPercent,
  formatQty,
  formatTime,
  METHOD_LABEL,
  type PaymentMethodCode,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Info,
  PackageCheck,
  Receipt,
  ScanBarcode,
  ShoppingCart,
  Tag,
  TriangleAlert,
  Truck,
  Wallet,
} from "lucide-react";
import { Navigate, useNavigate } from "react-router";
import { useGrant, useMe } from "../../app/session";
import { useShell } from "../../app/shell";
import { api } from "../../data/api";
import { scanRouter } from "../../scan/GlobalScan";
import { IconBubble } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { cx } from "../../ui/cx";
import { List, Row } from "../../ui/List";
import { keepMoney } from "../../ui/Money";
import { Notice, NoticeAction } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { Stat, Stats } from "../../ui/Stat";
import { EmptyState, ErrorState, Skeleton, SkeletonList } from "../../ui/States";
import { FirstSteps, useSetupStatus } from "./Setup";

export type Attention = {
  key: string;
  severity: "danger" | "warning" | "info";
  text: string;
  action: string;
  path: string;
};
type Dashboard = {
  today: string;
  numbers: {
    salesCents: number;
    vsLastWeekBp: number | null;
    tickets: number;
    averageTicketCents: number;
    cashCents: number;
    shiftOpen?: boolean;
    marginCents?: number;
    marginBp?: number | null;
  };
  attention: Attention[];
  byHour: { hour: number; todayCents: number; avgCents: number }[];
  methods: Partial<Record<PaymentMethodCode, number>>;
  top: { name: string; qty: number; unit: "unit" | "kg"; cents: number }[];
  deliveries: { id: string; number: string; supplier: string; when: string; status: string }[];
};
type Tasks = { tasks: { key: string; text: string; detail: string; path: string }[] };

/** Un color fijo por medio de pago (1 a 9 en la paleta de gráficos del kit). */
export const METHOD_TINT: Record<PaymentMethodCode, number> = {
  cash: 1,
  debit: 2,
  qr: 3,
  transfer: 4,
  credit: 5,
  account: 6,
};
const SEV = {
  danger: [CircleAlert, "peligro"],
  warning: [TriangleAlert, "alerta"],
  info: [Info, "info"],
} as const;

function longDate() {
  const s = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
  return `${s.charAt(0).toUpperCase()}${s.slice(1).replace(",", "")} · ${time}`;
}

function Header() {
  const me = useMe();
  const reg = useShell().register;
  return (
    <PageHeader
      title={`Hola, ${me?.member.name.split(" ")[0]}`}
      detail={
        <>
          {longDate()}
          <span className="hidden sm:inline">
            {" · "}
            {reg?.open
              ? `Caja abierta por ${reg.cashier ?? "—"} desde ${reg.since ?? ""}`
              : "Caja cerrada"}
          </span>
        </>
      }
    />
  );
}

/** Cuánto se vendió hoy: el número de la pantalla. Al lado, los que lo explican. */
function Numbers({ n }: { n: Dashboard["numbers"] }) {
  const up = (n.vsLastWeekBp ?? 0) >= 0;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Ventas" className="flex flex-col gap-1">
        <span className="text-texto-suave">Ventas de hoy</span>
        <span className="pui-money pui-money--hero">{formatMoney(n.salesCents)}</span>
        {n.vsLastWeekBp != null ? (
          <span className={cx("pui-delta", up ? "pui-delta--good" : "pui-delta--bad")}>
            <Arrow aria-hidden />
            {up ? "+" : "−"}
            {formatPercent(Math.abs(n.vsLastWeekBp))} vs. la semana pasada
          </span>
        ) : (
          <span className="text-sm text-texto-suave">Sin datos de la semana pasada</span>
        )}
      </section>
      <Stats>
        <Stat label="Tickets" value={String(n.tickets)} />
        <Stat label="Ticket promedio" value={formatMoney(n.averageTicketCents)} />
        {/* Con la caja cerrada no hay efectivo que mostrar: el estado ya está en el encabezado. */}
        {n.shiftOpen !== false && (
          <Stat label="Efectivo en caja" value={formatMoney(n.cashCents)} />
        )}
        {n.marginCents !== undefined && (
          <Stat
            label="Margen estimado"
            value={formatMoney(n.marginCents)}
            detail={n.marginBp != null ? `${formatPercent(n.marginBp)} de lo vendido` : undefined}
          />
        )}
      </Stats>
    </div>
  );
}

export function AttentionList({ items }: { items: Attention[] }) {
  return (
    <Card
      flush
      label="Requiere atención"
      title={
        <span className="flex items-center gap-2">
          Requiere atención
          {items.length > 0 && <span className="pui-count">{items.length}</span>}
        </span>
      }
    >
      {!items.length ? (
        <p className="px-5 pb-5 text-texto-suave">Todo en orden por ahora.</p>
      ) : (
        <List className="p-2 pt-0">
          {items.map((a) => {
            const [Icon, tone] = SEV[a.severity];
            return (
              <Row
                key={a.key}
                to={a.path}
                leading={<IconBubble icon={Icon} tone={tone} />}
                title={<span className="font-medium">{keepMoney(a.text)}</span>}
                trailing={<span className="hidden text-marca sm:inline">{a.action}</span>}
                chevron
              />
            );
          })}
        </List>
      )}
    </Card>
  );
}

function Shortcuts() {
  const navigate = useNavigate();
  const items: [string, typeof ShoppingCart, () => void][] = [
    ["Nueva venta", ShoppingCart, () => navigate("/vender")],
    ["Escanear", ScanBarcode, () => scanRouter.openCamera()],
    ["Recibir mercadería", PackageCheck, () => navigate("/compras/recepcion")],
    ["Nuevo pedido", Truck, () => navigate("/compras/sugerido")],
    ["Registrar gasto", Wallet, () => navigate("/caja?gasto=1")],
    ["Cambiar precios", Tag, () => navigate("/productos/precios")],
  ];
  return (
    <nav
      aria-label="Accesos rápidos"
      className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-6 lg:flex lg:gap-6"
    >
      {items.map(([label, Icon, go], i) => (
        <button
          key={label}
          type="button"
          onClick={go}
          className={cx("pui-action", i === 0 && "pui-action--primary")}
        >
          <span className="pui-action__icon">
            <Icon aria-hidden />
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}

function HourChart({ data }: { data: Dashboard["byHour"] }) {
  const used = data.filter((h) => h.todayCents || h.avgCents);
  const from = Math.min(8, ...used.map((h) => h.hour));
  const to = Math.max(22, ...used.map((h) => h.hour));
  const hours = data.filter((h) => h.hour >= from && h.hour <= to);
  const max = Math.max(1, ...hours.map((h) => Math.max(h.todayCents, h.avgCents)));
  return (
    <Card
      title="Ventas por hora"
      action={
        <ul className="pui-legend">
          <li>
            <i className="size-2.5 rounded-full bg-marca" /> Hoy
          </li>
          <li>
            <i className="w-4 border-t-2 border-dashed border-texto-suave" /> Promedio de 4 semanas
          </li>
        </ul>
      }
    >
      <div>
        <div
          className="flex h-44 items-end gap-1 border-b border-borde sm:gap-1.5"
          role="img"
          aria-label="Barras de ventas por hora"
        >
          {hours.map((h) => (
            <div
              key={h.hour}
              className="group relative flex h-full flex-1 items-end justify-center"
              title={`${h.hour} h: ${formatMoney(h.todayCents)} (promedio ${formatMoney(h.avgCents)})`}
            >
              <div
                className="w-full max-w-9 rounded-t-md bg-marca transition-opacity group-hover:opacity-80"
                style={{ height: `${(h.todayCents / max) * 100}%` }}
              />
              {h.avgCents > 0 && (
                <div
                  className="absolute inset-x-0 border-t-2 border-dashed border-texto-suave"
                  style={{ bottom: `${(h.avgCents / max) * 100}%` }}
                />
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-1 text-center text-xs text-texto-suave tabular-nums sm:gap-1.5">
          {hours.map((h, i) => (
            <span key={h.hour} className={cx("flex-1", i % 3 !== 0 && "invisible sm:visible")}>
              {h.hour}
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Methods({ methods }: { methods: Dashboard["methods"] }) {
  const entries = (Object.entries(methods) as [PaymentMethodCode, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  return (
    <Card title="Medios de pago" label="Medios de pago del día">
      {!total ? (
        <p className="text-texto-suave">Todavía no hay ventas hoy.</p>
      ) : (
        <>
          <div className="pui-prop" aria-hidden>
            {entries.map(([m, v]) => (
              <i key={m} data-tint={METHOD_TINT[m]} style={{ "--v": v } as React.CSSProperties} />
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {entries.map(([m, v]) => (
              <li key={m} className="flex items-center gap-2.5">
                <i className="pui-swatch" data-tint={METHOD_TINT[m]} />
                <span className="flex-1">{m === "account" ? "Fiado" : METHOD_LABEL[m]}</span>
                <span className="text-texto-suave">{Math.round((v / total) * 100)} %</span>
                <span className="tnum min-w-24 text-right font-semibold">{formatMoney(v)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function TopAndDeliveries({ d }: { d: Dashboard }) {
  // Lo vacío no ocupa lugar: sin ventas ni entregas, no se muestra nada.
  if (!d.top.length && !d.deliveries.length) return null;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {d.top.length > 0 && (
        <Card flush title="Lo más vendido hoy">
          <List as="ol" className="p-2 pt-0">
            {d.top.map((t, i) => (
              <Row
                key={t.name}
                dense
                leading={<span className="w-5 text-center text-texto-suave">{i + 1}</span>}
                title={<span className="font-medium">{t.name}</span>}
                trailing={formatMoney(t.cents)}
                trailingDetail={formatQty(t.qty, t.unit)}
              />
            ))}
          </List>
        </Card>
      )}
      {d.deliveries.length > 0 && (
        <Card flush title="Entregas esperadas">
          <List className="p-2 pt-0">
            {d.deliveries.map((x) => (
              <Row
                key={x.id}
                to="/compras/pedidos"
                dense
                leading={<IconBubble icon={Truck} tone="neutro" />}
                title={x.supplier}
                detail={`Pedido ${x.number}`}
                trailing={x.when}
                trailingDetail={x.status === "sent" ? "sin confirmar" : undefined}
              />
            ))}
          </List>
        </Card>
      )}
    </div>
  );
}

function StockerHome() {
  const q = useQuery({ queryKey: ["tasks"], queryFn: () => api<Tasks>("/api/dashboard/tasks") });
  return (
    <Page width="list">
      <Header />
      <Card flush title="Tus tareas">
        {q.isPending ? (
          <SkeletonList rows={3} className="p-2" />
        ) : q.isError ? (
          <ErrorState message="Las tareas se ven con conexión." onRetry={() => q.refetch()} />
        ) : !q.data.tasks.length ? (
          <EmptyState
            small
            icon={<CircleCheck />}
            title="No tenés tareas pendientes"
            body="Cuando haya mercadería para recibir o contar, aparece acá."
          />
        ) : (
          <List className="p-2 pt-0">
            {q.data.tasks.map((t) => (
              <Row
                key={t.key}
                to={t.path}
                leading={<IconBubble icon={ClipboardList} />}
                title={t.text}
                detail={t.detail}
                chevron
              />
            ))}
          </List>
        )}
      </Card>
      <p className="text-sm text-texto-suave">
        Las ventas, los costos y la caja no se ven con tu usuario.
      </p>
    </Page>
  );
}

/** Inicio: en cinco segundos, cómo viene el día y qué necesita atención. */
export function HomePage() {
  const me = useMe();
  const navigate = useNavigate();
  const reg = useShell().register;
  const reports = useGrant("reports");
  const role = me?.member.role;
  const enabled = role === "owner" || role === "manager";
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<Dashboard>("/api/dashboard"),
    enabled,
    refetchInterval: 60_000,
  });
  const setup = useSetupStatus(useGrant("settings") === "allow");
  const noSales = !q.data?.numbers.tickets;
  // El cajero no ve el panel: entra directo a Vender.
  if (role === "cashier") return <Navigate to="/vender" replace />;
  if (role === "stocker" || reports === "deny") return <StockerHome />;
  // Mientras no hay ventas, la checklist de primeros pasos reemplaza al panel.
  if (
    setup.data &&
    !setup.data.hasSales &&
    !setup.data.dismissed &&
    setup.data.done < setup.data.total
  ) {
    return (
      <Page width="list">
        <Header />
        <FirstSteps status={setup.data} />
      </Page>
    );
  }
  return (
    <Page>
      <Header />
      {q.isPending ? (
        <HomeSkeleton />
      ) : !q.data ? (
        <ErrorState
          message="El panel del día se ve con conexión. Vender y la caja andan igual."
          onRetry={() => q.refetch()}
        />
      ) : (
        <>
          {/* Si falló la última actualización, se sigue mostrando lo que había, con la hora. */}
          {q.isError && (
            <Notice
              tone="warn"
              role="status"
              action={<NoticeAction onClick={() => q.refetch()}>Reintentar</NoticeAction>}
            >
              Actualizado a las {formatTime(new Date(q.dataUpdatedAt))}: sin conexión, no se pudo
              traer lo último.
            </Notice>
          )}
          {/* Sin ventas hoy, en vez de un panel en cero, una sola tarjeta con qué hacer. */}
          {noSales ? (
            <Card>
              <EmptyState
                small
                title="Todavía no hay ventas hoy"
                body="Cuando vendas, acá ves cómo viene el día."
                icon={<Receipt />}
                action={
                  <Button onClick={() => navigate(reg?.open ? "/vender" : "/caja")}>
                    {reg?.open ? "Nueva venta" : "Abrir caja"}
                  </Button>
                }
              />
            </Card>
          ) : (
            <Numbers n={q.data.numbers} />
          )}
          <Shortcuts />
          <div
            className={cx(
              "grid items-start gap-5",
              !noSales && "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]",
            )}
          >
            <AttentionList items={q.data.attention} />
            {!noSales && <Methods methods={q.data.methods} />}
          </div>
          {!noSales && <HourChart data={q.data.byHour} />}
          <TopAndDeliveries d={q.data} />
        </>
      )}
    </Page>
  );
}

function HomeSkeleton() {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-12 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-card" />
    </div>
  );
}
