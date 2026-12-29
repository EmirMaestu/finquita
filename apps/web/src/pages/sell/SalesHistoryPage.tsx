import {
  formatDate,
  formatMoney,
  formatQty,
  formatTime,
  METHOD_LABEL,
  type PaymentMethodCode,
  saleNumberLabel,
  todayAR,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { Receipt, X } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useGrant, useMe, useTakenAway } from "../../app/session";
import { requestPin } from "../../auth/pinAuth";
import { useRegister } from "../../cash/useRegister";
import { api, OfflineError } from "../../data/api";
import { localDb } from "../../data/db";
import { useSettings } from "../../data/settings";
import { returnSaleLocal, voidSaleLocal } from "../../sell/afterSale";
import { printTicket, shareTicket, ticketFromSale } from "../../sell/ticket";
import { useSyncStatus } from "../../sync/status";
import { Button, IconButton } from "../../ui/Button";
import { GroupLabel } from "../../ui/Card";
import { Chip, FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { DetailPanel, SplitView } from "../../ui/DetailPanel";
import { SelectField, TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { List } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, ErrorState, OfflineBanner, SkeletonList } from "../../ui/States";
import { Stepper } from "../../ui/Stepper";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";

type Line = {
  id: string;
  productId: string | null;
  kind: string;
  description: string;
  qty: number;
  unit: "unit" | "kg";
  unitPriceCents: number;
  totalCents: number;
  discountCents: number;
  returnedQty?: number;
};
type Pay = { method: PaymentMethodCode; amountCents: number };
type SaleDetail = {
  id: string;
  number: number;
  deviceAt: string;
  memberName: string | null;
  customerId: string | null;
  customerName?: string | null;
  registerName?: string | null;
  status: "completed" | "voided";
  totalCents: number;
  subtotalCents: number;
  discountCents: number;
  surchargeCents: number;
  changeCents: number;
  lines: Line[];
  payments: Pay[];
  timeline?: { at: string; text: string }[];
  returns?: { totalCents: number }[];
  local?: boolean;
};
type SaleRow = {
  id: string;
  number: number;
  deviceAt: string;
  memberName: string | null;
  customerName?: string | null;
  totalCents: number;
  status: string;
  methods: PaymentMethodCode[];
  returnedCents: number;
  local?: boolean;
};

/** Medio o estado; se combina con el día y el cajero (antes cada filtro borraba al otro). */
const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "cash", label: "Efectivo" },
  { id: "card", label: "Tarjeta" },
  { id: "account", label: "Fiado" },
  { id: "voided", label: "Anuladas" },
  { id: "returned", label: "Con devolución" },
] as const;

/** Ventas guardadas en este dispositivo (sin conexión, es lo que hay). */
async function localSales(): Promise<SaleDetail[]> {
  const rows = (await localDb().sales.toArray()) as unknown as SaleDetail[];
  return rows
    .map((r) => ({ ...r, local: true }))
    .sort((a, b) => (a.deviceAt < b.deviceAt ? 1 : -1));
}

function statusChip(s: { status: string; returnedCents?: number }) {
  if (s.status === "voided") return <Chip tone="peligro">Anulada</Chip>;
  if (s.returnedCents) return <Chip tone="alerta">Con devolución</Chip>;
  return <Chip tone="ok">Cobrada</Chip>;
}

const REASONS = {
  expired: "Vencido",
  faulty: "Fallado",
  exchange: "Cambio",
  billing_error: "Error de cobro",
  other: "Otro",
} as const;

function ReturnDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const me = useMe();
  const grant = useGrant("void_sale");
  const reg = useRegister();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [dest, setDest] = useState<Record<string, "shelf" | "waste">>({});
  const [reason, setReason] = useState<keyof typeof REASONS>("expired");
  const [method, setMethod] = useState<"cash" | "same" | "credit">("cash");
  const lines = sale.lines.filter((l) => l.kind === "product" || l.kind === "misc");
  const items = lines
    .filter((l) => (qty[l.id] ?? 0) > 0)
    .map((l) => ({
      saleLineId: l.id,
      qty: qty[l.id] ?? 0,
      totalCents: Math.round((l.totalCents / l.qty) * (qty[l.id] ?? 0)),
      destination: dest[l.id] ?? (reason === "expired" || reason === "faulty" ? "waste" : "shelf"),
    }));
  const total = items.reduce((s, i) => s + i.totalCents, 0);
  const submit = async () => {
    if (!me || !items.length) return;
    let auth: string | null = null;
    if (grant === "pin") {
      const a = await requestPin(
        "void_sale",
        `Devolución de ${formatMoney(total)} de la ${saleNumberLabel(sale.number).toLowerCase()} · pedido por ${me.member.name}.`,
      );
      if (!a) return;
      auth = a.memberId;
    }
    await returnSaleLocal({
      memberId: me.member.id,
      authorizedBy: auth,
      sale: { ...sale, customerId: sale.customerId },
      shiftId: reg.shift?.id ?? null,
      reason,
      refundMethod: method,
      lines: items,
    });
    toast({ text: `Devolución registrada: ${formatMoney(total)}` });
    onClose();
  };
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={`Devolver de la ${saleNumberLabel(sale.number).toLowerCase()}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} disabled={!items.length} locked={grant === "pin"}>
            Devolver {formatMoney(total)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="pui-text text-texto-suave">
          Elegí qué vuelve y cómo se devuelve la plata. Queda registrado quién lo hizo.
        </p>
        <List card label="Productos de la venta">
          {lines.map((l) => {
            const max = l.qty - (l.returnedQty ?? 0);
            const back = (qty[l.id] ?? 0) > 0;
            const d =
              dest[l.id] ?? (reason === "expired" || reason === "faulty" ? "waste" : "shelf");
            return (
              <li key={l.id} className="flex flex-col gap-3 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="pui-row__body">
                    <span className="pui-row__title">{l.description}</span>
                    <span className="pui-row__sub">
                      Vendido {formatQty(l.qty, l.unit)}
                      {l.returnedQty ? ` · ya devuelto ${formatQty(l.returnedQty, l.unit)}` : ""}
                    </span>
                  </span>
                  {l.unit === "unit" ? (
                    <Stepper
                      big
                      label={l.description}
                      value={qty[l.id] ?? 0}
                      onChange={(v) => setQty((q) => ({ ...q, [l.id]: Math.min(max, v) }))}
                    />
                  ) : (
                    <FilterChip
                      active={back}
                      onClick={() => setQty((q) => ({ ...q, [l.id]: q[l.id] ? 0 : max }))}
                    >
                      {formatQty(max, "kg")}
                    </FilterChip>
                  )}
                </div>
                {/* Qué pasa con lo devuelto, dicho como pregunta (antes: "Góndola / Merma" sueltos). */}
                {back && (
                  <Segmented
                    fill
                    label={`¿Qué pasa con ${l.description}?`}
                    value={d}
                    options={[
                      { id: "shelf", label: "Vuelve a la góndola" },
                      { id: "waste", label: "Va a merma" },
                    ]}
                    onChange={(id) => setDest((x) => ({ ...x, [l.id]: id }))}
                  />
                )}
              </li>
            );
          })}
        </List>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Motivo"
            value={reason}
            onChange={(e) => setReason(e.target.value as keyof typeof REASONS)}
          >
            {Object.entries(REASONS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Devolver con"
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="cash">Efectivo</option>
            <option value="same">El mismo medio de pago</option>
            <option value="credit" disabled={!sale.customerId}>
              Saldo a favor del cliente
            </option>
          </SelectField>
        </div>
      </div>
    </Sheet>
  );
}

function VoidDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const me = useMe();
  const grant = useGrant("void_sale");
  const reg = useRegister();
  const [reason, setReason] = useState("");
  const submit = async () => {
    if (!me || !reason.trim()) return;
    let auth: string | null = null;
    if (grant === "pin") {
      const a = await requestPin(
        "void_sale",
        `Anular la ${saleNumberLabel(sale.number).toLowerCase()} de ${formatMoney(sale.totalCents)} · pedido por ${me.member.name}.`,
      );
      if (!a) return;
      auth = a.memberId;
    }
    await voidSaleLocal({
      memberId: me.member.id,
      authorizedBy: auth,
      sale,
      shiftId: reg.shift?.id ?? null,
      reason: reason.trim(),
    });
    toast({ text: `${saleNumberLabel(sale.number)} anulada` });
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Anular la ${saleNumberLabel(sale.number).toLowerCase()}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar <Key>Esc</Key>
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit()}
            disabled={!reason.trim()}
            locked={grant === "pin"}
          >
            {grant === "pin" ? "Anular con PIN" : "Anular"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="pui-text text-texto-suave">
          La venta queda visible como Anulada; nunca se borra. Vuelve el stock y sale la plata de la
          caja.
        </p>
        <TextField
          label="Motivo"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Error de cobro"
        />
      </div>
    </Sheet>
  );
}

function SaleDetailView({ id, onClose }: { id: string; onClose?: () => void }) {
  const me = useMe();
  const settings = useSettings();
  const voidGrant = useGrant("void_sale");
  const canVoid = voidGrant !== "deny";
  const pinToVoid = voidGrant === "pin";
  const takenAway = useTakenAway("void_sale");
  const { version } = useSyncStatus();
  const [dialog, setDialog] = useState<null | "return" | "void">(null);
  const q = useQuery({
    queryKey: ["sale", id, version],
    queryFn: async (): Promise<SaleDetail | null> => {
      try {
        return await api<SaleDetail>(`/api/sales/${id}`);
      } catch (err) {
        const local = (await localDb().sales.get(id)) as unknown as SaleDetail | undefined;
        if (local) return { ...local, local: true };
        if (err instanceof OfflineError) return null;
        throw err;
      }
    },
    placeholderData: (p) => p,
  });
  if (q.isPending) return <SkeletonList rows={4} className="p-4" />;
  if (q.isError || !q.data)
    return <ErrorState message="No pudimos abrir la venta." onRetry={() => q.refetch()} />;
  const s = q.data;
  const ticket = () =>
    ticketFromSale(
      { ...s, memberName: s.memberName ?? "" },
      me?.business ?? { name: "Mostrador" },
      settings.tickets.footer,
      s.customerName,
    );
  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="pui-title">{saleNumberLabel(s.number)}</h2>
          <p className="pui-text pui-text--sm text-texto-suave">
            {formatDate(new Date(s.deviceAt))} {formatTime(new Date(s.deviceAt))} ·{" "}
            {[s.memberName, s.registerName, s.customerName ?? "sin cliente"]
              .filter(Boolean)
              .join(" · ")}
            {s.local ? " · sin sincronizar" : ""}
          </p>
        </div>
        {statusChip({
          status: s.status,
          returnedCents: s.returns?.reduce((a, r) => a + r.totalCents, 0),
        })}
        {onClose && (
          <IconButton label="Cerrar" onClick={onClose} className="-mt-2 -mr-2">
            <X aria-hidden />
          </IconButton>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
        <span
          className={cx(
            "tnum text-4xl leading-none font-semibold tracking-tight",
            s.status === "voided" && "text-texto-suave line-through",
          )}
        >
          {formatMoney(s.totalCents)}
        </span>
        <ul className="m-0 list-none divide-y divide-borde p-0">
          {s.lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-2.5">
              <span className="min-w-0">
                {l.description}
                <span className="block text-sm text-texto-suave">
                  {formatQty(l.qty, l.unit)} × {formatMoney(l.unitPriceCents)}
                </span>
              </span>
              <span className="tnum font-semibold">{formatMoney(l.totalCents)}</span>
            </li>
          ))}
        </ul>
        <dl className="m-0 flex flex-col gap-2 border-t border-borde pt-3">
          {s.payments.map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: los pagos de una venta no cambian de orden
            <div key={i} className="flex justify-between gap-3">
              <dt className="text-texto-suave">{METHOD_LABEL[p.method]}</dt>
              <dd className="tnum m-0 font-semibold">{formatMoney(p.amountCents)}</dd>
            </div>
          ))}
          {s.changeCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-texto-suave">Vuelto</dt>
              <dd className="tnum m-0 font-semibold">{formatMoney(s.changeCents)}</dd>
            </div>
          )}
        </dl>
        {Boolean(s.timeline?.length) && (
          <div className="flex flex-col gap-1.5">
            <GroupLabel>Historial</GroupLabel>
            {s.timeline?.map((t) => (
              <div key={`${t.at}-${t.text}`} className="flex gap-3 text-sm">
                <span className="tnum text-texto-suave">{formatTime(new Date(t.at))}</span>
                <span>{t.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-borde pt-4">
        <Button
          variant="outline"
          onClick={() => void printTicket(ticket(), settings.tickets.width)}
        >
          Reimprimir
        </Button>
        <Button
          variant="outline"
          onClick={() => void shareTicket(ticket(), settings.tickets.width)}
        >
          Compartir
        </Button>
        {canVoid && s.status === "completed" && (
          <>
            <Button variant="outline" onClick={() => setDialog("return")}>
              Devolver
            </Button>
            <Button variant="danger-soft" locked={pinToVoid} onClick={() => setDialog("void")}>
              Anular
            </Button>
          </>
        )}
        {takenAway && s.status === "completed" && (
          <Button variant="secondary" locked disabled className="col-span-2">
            Anular: pedile a un encargado
          </Button>
        )}
      </div>
      {dialog === "return" && <ReturnDialog sale={s} onClose={() => setDialog(null)} />}
      {dialog === "void" && <VoidDialog sale={s} onClose={() => setDialog(null)} />}
    </>
  );
}

/** Historial de ventas: lista con filtros y búsqueda por número; el detalle a la derecha. */
export function SalesHistoryPage() {
  const can = useCan("sell");
  const wide = useWide();
  const navigate = useNavigate();
  const params = useParams();
  const { version } = useSyncStatus();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  // Día: hoy, una fecha elegida o todas.
  const [day, setDay] = useState<string | null>(todayAR());
  const [memberId, setMemberId] = useState("");
  const me = useMe();
  const seesOthers = me?.member.role !== "cashier";
  // Las personas salen de la copia local (también sin conexión).
  const people = useQuery({
    queryKey: ["local-members"],
    queryFn: async () =>
      ((await localDb().members.toArray()) as unknown as { id: string; name: string }[]).sort(
        (a, b) => a.name.localeCompare(b.name, "es"),
      ),
    enabled: can && seesOthers,
  });
  const [search] = useSearchParams();
  // Desde un aviso o el buscador se llega con el número puesto.
  const [number, setNumber] = useState(search.get("numero")?.replace(/\D/g, "") ?? "");
  const q = useQuery({
    queryKey: ["sales", filter, day, memberId, number, version],
    // Sin permiso de vender no se pide nada (eran ocho 403 con el repositor).
    enabled: can,
    placeholderData: (p) => p,
    queryFn: async (): Promise<{ rows: SaleRow[]; offline: boolean }> => {
      const p = new URLSearchParams();
      if (number) p.set("number", number);
      else if (day) {
        p.set("from", day);
        p.set("to", day);
      }
      if (memberId) p.set("memberId", memberId);
      if (filter === "cash") p.set("method", "cash");
      if (filter === "card") p.set("method", "card");
      if (filter === "account") p.set("method", "account");
      if (filter === "voided") p.set("status", "voided");
      if (filter === "returned") p.set("status", "returned");
      const local = await localSales();
      try {
        const server = await api<SaleRow[]>(`/api/sales?${p}`);
        // Las de este dispositivo que todavía no llegaron al servidor, arriba.
        const ids = new Set(server.map((s) => s.id));
        const queued = new Set(
          (await localDb().queue.toArray())
            .filter((x) => x.type === "sale.create")
            .map((x) => (x.op.payload as { id: string }).id),
        );
        const pending = local
          .filter((l) => queued.has(l.id) && !ids.has(l.id))
          .map((l) => ({ ...l, methods: l.payments.map((x) => x.method), returnedCents: 0 }));
        return { rows: [...pending, ...server], offline: false };
      } catch (err) {
        if (!(err instanceof OfflineError)) throw err;
        return {
          rows: local.map((l) => ({
            ...l,
            methods: l.payments.map((x) => x.method),
            returnedCents: 0,
          })),
          offline: true,
        };
      }
    },
  });
  if (!can) return <NoPermissionFor perm="sell" />;
  const selected = params.id ?? null;
  const openSale = (id: string) =>
    navigate(`/vender/historial/${id}`, { replace: wide && !!selected });
  const rows = (q.data?.rows ?? []).filter((r) =>
    filter === "card" ? r.methods.some((m) => m === "debit" || m === "credit") : true,
  );
  const list = q.isPending ? (
    <SkeletonList />
  ) : q.isError ? (
    <ErrorState onRetry={() => q.refetch()} />
  ) : !rows.length ? (
    <EmptyState
      icon={<Receipt />}
      title={number ? `No hay ninguna venta ${number}` : "No hay ventas con ese filtro"}
      body={
        !number && filter === "all" && day === todayAR() ? "Todavía no hay ventas hoy." : undefined
      }
      action={
        day === todayAR() ? (
          <Button variant="secondary" onClick={() => navigate("/vender")}>
            Nueva venta
          </Button>
        ) : undefined
      }
    />
  ) : (
    <div className="pui-table-wrap">
      <table className="pui-table" aria-label="Ventas">
        <thead>
          <tr>
            <th>Venta</th>
            <th className="hidden sm:table-cell">Cajero y cliente</th>
            <th className={cx("hidden", !selected && "lg:table-cell")}>Medio</th>
            <th className={cx("hidden", !selected && "md:table-cell")}>Estado</th>
            <th className="is-num">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const who = [r.memberName, r.customerName, r.local && "sin sincronizar"]
              .filter(Boolean)
              .join(" · ");
            const voided = r.status === "voided";
            return (
              <tr
                key={r.id}
                data-href
                tabIndex={0}
                aria-selected={selected === r.id}
                onClick={() => openSale(r.id)}
                onKeyDown={(e) => e.key === "Enter" && openSale(r.id)}
                className="outline-offset-[-2px]"
              >
                <td>
                  <span className="tnum font-semibold">{String(r.number).padStart(6, "0")}</span>
                  <span className="tnum block text-sm text-texto-suave">
                    {day ? "" : `${formatDate(new Date(r.deviceAt))} · `}
                    {formatTime(new Date(r.deviceAt))}
                    <span className="sm:hidden"> · {who}</span>
                  </span>
                </td>
                <td className="hidden sm:table-cell">{who}</td>
                <td className={cx("hidden text-texto-suave", !selected && "lg:table-cell")}>
                  {r.methods.map((m) => METHOD_LABEL[m]).join(" + ")}
                </td>
                <td className={cx("hidden", !selected && "md:table-cell")}>{statusChip(r)}</td>
                <td className="is-num">
                  <span
                    className={cx(
                      "tnum font-semibold",
                      voided && "font-normal text-texto-suave line-through",
                    )}
                  >
                    {formatMoney(r.totalCents)}
                  </span>
                  {/* Donde no entra la columna del estado, se dice abajo del total si no es el común. */}
                  {(voided || r.returnedCents > 0) && (
                    <span className={cx("block text-sm text-peligro", !selected && "md:hidden")}>
                      {voided ? "Anulada" : "Con devolución"}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <Page>
      {(wide || !selected) && (
        <PageHeader
          title="Ventas"
          back={{ label: "Volver a Vender", to: "/vender" }}
          actions={
            <SearchField
              label="Número de venta"
              placeholder="N° de venta"
              inputMode="numeric"
              value={number}
              onChange={(v) => setNumber(v.replace(/\D/g, ""))}
              className="w-full sm:w-56"
            />
          }
        />
      )}
      <SplitView
        open={Boolean(selected)}
        list={
          <>
            <div className="flex flex-col gap-4">
              <div className="pui-chips">
                {FILTERS.map((f) => (
                  <FilterChip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                  </FilterChip>
                ))}
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
                <Segmented
                  label="Día"
                  value={day === todayAR() ? "today" : day === null ? "all" : "other"}
                  options={[
                    { id: "today", label: "Hoy" },
                    { id: "all", label: "Todos los días" },
                  ]}
                  onChange={(d) => setDay(d === "today" ? todayAR() : null)}
                  className="col-span-2"
                />
                <TextField
                  label="Fecha"
                  type="date"
                  value={day ?? ""}
                  onChange={(e) => setDay(e.target.value || null)}
                  className="sm:w-44"
                />
                {seesOthers && (
                  <SelectField
                    label="Cajero"
                    value={memberId}
                    onChange={(e) => setMemberId(e.target.value)}
                    className="sm:w-44"
                  >
                    <option value="">Todos</option>
                    {(people.data ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </SelectField>
                )}
              </div>
            </div>
            {q.data?.offline && (
              <OfflineBanner>Sin conexión: se ven las ventas de este dispositivo.</OfflineBanner>
            )}
            {list}
          </>
        }
        detail={
          selected && (
            <DetailPanel
              label="Detalle de la venta"
              backLabel="Ventas"
              onBack={() => navigate("/vender/historial")}
              pinned
            >
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <SaleDetailView
                  key={selected}
                  id={selected}
                  onClose={wide ? () => navigate("/vender/historial") : undefined}
                />
              </div>
            </DetailPanel>
          )
        }
      />
    </Page>
  );
}
