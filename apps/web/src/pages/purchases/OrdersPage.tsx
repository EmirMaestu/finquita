import {
  formatDate,
  formatMoney,
  formatQty,
  formatTime,
  newId,
  ORDER_STATUS,
  type OrderStatus,
  orderNumber,
  plural,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, MessageCircle, Plus, Repeat, X } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { ApiError, api, downloadFile } from "../../data/api";
import { IconBubble } from "../../ui/Avatar";
import { Button, IconButton, LinkButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip, FilterChip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { DetailPanel, SplitView } from "../../ui/DetailPanel";
import { CellInput, SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";
import { PurchasesHeader } from "./PurchasesTabs";

type OrderRow = {
  id: string;
  number: number;
  status: OrderStatus;
  supplierName: string;
  expectedOn: string | null;
  sentAt: string | null;
  createdAt: string;
  totalCents?: number;
  lineCount: number;
};
type OrderLine = {
  id: string;
  description: string;
  qtyOrdered: number;
  qtyConfirmed: number | null;
  qtyReceived: number | null;
  unit: "unit" | "kg";
  packQty: number | null;
  unitCostCents?: number | null;
};
export type OrderDetail = {
  id: string;
  number: number;
  status: OrderStatus;
  expectedOn: string | null;
  notes: string | null;
  totalCents?: number;
  supplier: {
    id: string;
    name: string;
    contactName: string | null;
    whatsapp: string | null;
    channel: string;
  };
  lines: OrderLine[];
  nextSteps: OrderStatus[];
  timeline: { at: string; status: OrderStatus; note?: string; by: string | null }[];
  message: { text: string; url: string; phone: string | null };
};
type Standing = {
  id: string;
  name: string;
  supplierName: string;
  weekdays: number[];
  lines: { productId: string; name: string; qty: number; unit: "unit" | "kg" }[];
};

const FILTERS: [string, OrderStatus[] | null][] = [
  ["Todos", null],
  ["Borrador", ["draft"]],
  ["Enviado", ["sent"]],
  ["Confirmado", ["confirmed", "changed"]],
  ["Recibido", ["partial", "received"]],
  ["Cerrado", ["closed"]],
  ["Cancelado", ["cancelled"]],
];

const STEP_LABEL: Partial<Record<OrderStatus, string>> = {
  sent: "Marcar enviado",
  confirmed: "Marcar confirmado",
  changed: "Confirmado con cambios",
  closed: "Cerrar pedido",
  cancelled: "Cancelar pedido",
};

const shortDate = (d: string | null) => (d ? formatDate(d).slice(0, 5) : "—");
const q = (n: number | null, unit: "unit" | "kg") => (n == null ? "—" : formatQty(n, unit));

/** Vista previa del mensaje y del PDF antes de abrir el chat (wa.me). */
export function SendSheet({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const qc = useQueryClient();
  // WhatsApp es el camino solo con permiso (matriz) y con el teléfono del proveedor cargado;
  // si no, se copia el texto o se baja el PDF y se marca enviado a mano.
  const canWhatsapp = useCan("send_orders");
  const viaWhatsapp = canWhatsapp && Boolean(order.message.phone);
  const mark = useMutation({
    mutationFn: (via: "whatsapp" | "pdf") =>
      api(`/api/orders/${order.id}/status`, { body: { status: "sent", via } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["orders"] });
      await qc.invalidateQueries({ queryKey: ["order", order.id] });
      toast({ text: `Pedido ${orderNumber(order.number)} marcado como enviado` });
      onClose();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={`Enviar pedido ${orderNumber(order.number)}`}
      footer={
        <>
          <Button
            variant="outline"
            icon={<Download aria-hidden />}
            onClick={() =>
              void downloadFile(
                `/api/orders/${order.id}/pdf`,
                `pedido-${orderNumber(order.number)}.pdf`,
              )
            }
          >
            PDF para adjuntar
          </Button>
          {!viaWhatsapp && (
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(order.message.text)
                  .then(() => toast({ text: "Texto copiado" }))
                  .catch(() => toast({ text: "No se pudo copiar", tone: "error" }))
              }
            >
              Copiar texto
            </Button>
          )}
          {viaWhatsapp ? (
            <LinkButton
              href={order.message.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => mark.mutate("whatsapp")}
            >
              <MessageCircle aria-hidden /> Abrir WhatsApp
            </LinkButton>
          ) : (
            <Button busy={mark.isPending} onClick={() => mark.mutate("pdf")}>
              Marcar enviado
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="text-texto-suave">
          Para {order.supplier.name}
          {order.message.phone
            ? ` · +${order.message.phone}`
            : " · sin WhatsApp cargado: copiá el texto o mandá el PDF"}
          {!canWhatsapp && " · mandarlo por WhatsApp lo hace el dueño"}
        </div>
        <section aria-label="Mensaje">
          <pre className="m-0 max-h-[50vh] overflow-auto rounded-card rounded-br-sm bg-marca-suave p-4 font-sans leading-snug whitespace-pre-wrap text-sobre-marca-suave">
            {order.message.text}
          </pre>
        </section>
        <p className="text-sm text-texto-suave">
          {viaWhatsapp
            ? "Al abrir WhatsApp el pedido queda como enviado. El PDF lo adjuntás en el chat si el proveedor lo pide."
            : 'Cuando lo mandes, tocá "Marcar enviado".'}
        </p>
      </div>
    </Sheet>
  );
}

function ConfirmSheet({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const [got, setGot] = useState<Record<string, string>>(
    Object.fromEntries(
      order.lines.map((l) => [l.id, String(l.qtyConfirmed ?? l.qtyOrdered).replace(".", ",")]),
    ),
  );
  const save = useMutation({
    mutationFn: () =>
      api(`/api/orders/${order.id}/status`, {
        body: {
          status: "confirmed",
          confirmed: order.lines.map((l) => ({
            lineId: l.id,
            qty: Number((got[l.id] ?? "0").replace(",", ".")) || 0,
          })),
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["orders"] });
      await qc.invalidateQueries({ queryKey: ["order", order.id] });
      onClose();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Lo que confirmó el proveedor"
      footer={
        <Button busy={save.isPending} onClick={() => save.mutate()}>
          Guardar lo que confirmó
        </Button>
      }
    >
      <ul className="pui-list pui-list--divided">
        {order.lines.map((l) => (
          <li key={l.id} className="flex min-h-16 items-center gap-3 py-2">
            <span className="flex-1">
              {l.description}
              <span className="block text-sm text-texto-suave">
                pedido {q(l.qtyOrdered, l.unit)}
              </span>
            </span>
            <CellInput
              aria-label={`Confirmado ${l.description}`}
              inputMode="decimal"
              value={got[l.id] ?? ""}
              onChange={(e) =>
                setGot((g) => ({ ...g, [l.id]: e.target.value.replace(/[^\d,]/g, "") }))
              }
            />
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function OrderView({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [confirming, setConfirming] = useState(false);
  const canWhatsapp = useCan("send_orders");
  const d = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderDetail>(`/api/orders/${id}`),
  });
  const step = useMutation({
    mutationFn: (status: OrderStatus) => api(`/api/orders/${id}/status`, { body: { status } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["orders"] });
      await qc.invalidateQueries({ queryKey: ["order", id] });
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo cambiar.", tone: "error" }),
  });
  if (d.isPending) return <SkeletonList rows={5} />;
  if (d.isError) return <ErrorState onRetry={() => d.refetch()} />;
  const o = d.data;
  const sending = params.get("enviar") === "1";
  const st = ORDER_STATUS[o.status];
  // Las columnas aparecen cuando hay algo que mostrar: un borrador solo tiene lo pedido.
  const showConfirmed = o.lines.some((l) => l.qtyConfirmed != null);
  const showReceived = o.lines.some((l) => l.qtyReceived != null);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-2">
        <Chip tone={st.tone} size="md">
          {st.label}
        </Chip>
        <h2 className="pui-title">
          Pedido {orderNumber(o.number)} · {o.supplier.name}
        </h2>
        <div className="text-texto-suave">
          {o.expectedOn ? `Entrega ${shortDate(o.expectedOn)}` : "Sin fecha de entrega"}
          {o.supplier.contactName ? ` · ${o.supplier.contactName}` : ""} ·{" "}
          {plural(o.lines.length, "producto", "productos")}
        </div>
        {o.totalCents !== undefined && (
          <div className="pui-money pui-money--lg">{formatMoney(o.totalCents)}</div>
        )}
      </div>
      <div className="pui-table-wrap">
        <table className="pui-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th className="is-num">Pedido</th>
              {showConfirmed && <th className="is-num">Confirmado</th>}
              {showReceived && <th className="is-num">Recibido</th>}
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td className="is-num">{q(l.qtyOrdered, l.unit)}</td>
                {showConfirmed && (
                  <td
                    className={cx(
                      "is-num",
                      l.qtyConfirmed != null &&
                        l.qtyConfirmed !== l.qtyOrdered &&
                        "font-semibold text-alerta",
                    )}
                  >
                    {q(l.qtyConfirmed, l.unit)}
                  </td>
                )}
                {showReceived && <td className="is-num">{q(l.qtyReceived, l.unit)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {o.notes && <Notice tone="neutral">{o.notes}</Notice>}
      <div className="flex flex-wrap gap-2">
        {o.status === "draft" && (
          <Button
            icon={<MessageCircle aria-hidden />}
            onClick={() => setParams((p) => ({ ...Object.fromEntries(p), enviar: "1" }))}
          >
            {canWhatsapp ? "Enviar por WhatsApp" : "Enviar pedido"}
          </Button>
        )}
        {o.status === "draft" && (
          <Button
            variant="outline"
            busy={step.isPending}
            onClick={() =>
              // El camión llegó sin que el pedido saliera por acá: queda enviado y se recibe.
              step.mutateAsync("sent").then(() => navigate(`/compras/recepcion?pedido=${o.id}`))
            }
          >
            Ya llegó: recibir
          </Button>
        )}
        {o.nextSteps.includes("confirmed") && (
          <Button variant="outline" onClick={() => step.mutate("confirmed")}>
            Marcar confirmado
          </Button>
        )}
        {o.nextSteps.includes("changed") && (
          <Button variant="outline" onClick={() => setConfirming(true)}>
            Cargar cambios del proveedor
          </Button>
        )}
        {["sent", "confirmed", "changed", "partial"].includes(o.status) && (
          // Lo que sigue con un pedido en camino es recibirlo: va como primaria (diseño 05).
          <Button onClick={() => navigate(`/compras/recepcion?pedido=${o.id}`)}>
            Recibir mercadería
          </Button>
        )}
        {o.nextSteps
          .filter((s) => s === "sent" || s === "closed")
          .map((s) => (
            <Button key={s} variant="outline" onClick={() => step.mutate(s)}>
              {STEP_LABEL[s]}
            </Button>
          ))}
        <Button
          variant="ghost"
          icon={<Download aria-hidden />}
          onClick={() =>
            void downloadFile(`/api/orders/${o.id}/pdf`, `pedido-${orderNumber(o.number)}.pdf`)
          }
        >
          PDF
        </Button>
        {o.nextSteps.includes("cancelled") && (
          <Button
            variant="ghost"
            className="text-peligro"
            onClick={async () => {
              if (
                await askConfirm({
                  title: `¿Cancelar el pedido ${orderNumber(o.number)}?`,
                  body: "Queda cancelado para siempre: si lo necesitás, armás uno nuevo.",
                  confirm: "Cancelar pedido",
                  danger: true,
                })
              )
                step.mutate("cancelled");
            }}
          >
            Cancelar pedido
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="pui-title pui-title--xs">Línea de tiempo</h3>
        <ol className="pui-timeline" aria-label="Línea de tiempo">
          {o.timeline.map((t) => (
            <li key={`${t.at}${t.status}`} data-done>
              <span className="font-semibold">
                {ORDER_STATUS[t.status].label}
                {t.by ? ` · ${t.by}` : ""}
              </span>
              <span className="block text-sm text-texto-suave">
                {formatDate(new Date(t.at)).slice(0, 5)} {formatTime(new Date(t.at))}
                {t.note ? ` · ${t.note}` : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {sending && (
        <SendSheet
          order={o}
          onClose={() =>
            setParams((p) => {
              const n = new URLSearchParams(p);
              n.delete("enviar");
              return n;
            })
          }
        />
      )}
      {confirming && <ConfirmSheet order={o} onClose={() => setConfirming(false)} />}
    </div>
  );
}

const WEEK = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** Pedido fijo nuevo: proveedor, días y productos con su cantidad. */
function StandingForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<{ id: string; name: string }[]>("/api/suppliers?light=1"),
  });
  const [supplierId, setSupplierId] = useState("");
  const [name, setName] = useState("Reparto diario");
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<{ productId: string; name: string; qty: string }[]>([]);
  const found = useQuery({
    queryKey: ["standing-search", search],
    queryFn: () =>
      api<{ items: { id: string; name: string }[] }>(
        `/api/products?q=${encodeURIComponent(search)}&limit=6`,
      ),
    enabled: search.trim().length > 1,
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/api/standing-orders/${newId()}`, {
        method: "PUT",
        body: {
          supplierId,
          name: name.trim(),
          weekdays: days,
          lines: lines
            .map((l) => ({ productId: l.productId, qty: Number(l.qty.replace(",", ".")) || 0 }))
            .filter((l) => l.qty > 0),
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["standing-orders"] });
      onClose();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Nuevo pedido fijo"
      footer={
        <Button
          disabled={!supplierId || !lines.length}
          busy={save.isPending}
          onClick={() => save.mutate()}
        >
          Guardar pedido fijo
        </Button>
      }
    >
      <div className="pui-form">
        <SelectField
          label="Proveedor"
          value={supplierId}
          onChange={(e) => setSupplierId(e.target.value)}
        >
          <option value="">Elegí</option>
          {(suppliers.data ?? []).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </SelectField>
        <TextField label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="pui-field__label mb-1.5">Días en que se manda</legend>
          <div className="pui-chips">
            {WEEK.map((d, i) => (
              <FilterChip
                key={d}
                active={days.includes(i)}
                onClick={() =>
                  setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i].sort()))
                }
              >
                {d}
              </FilterChip>
            ))}
          </div>
        </fieldset>
        <TextField
          label="Agregar producto"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pan francés"
        />
        {search.trim().length > 1 && !!found.data?.items.length && (
          <List card label="Resultados">
            {found.data.items.map((p) => (
              <Row
                key={p.id}
                dense
                title={p.name}
                trailing={<Plus size={18} aria-hidden className="text-marca" />}
                onClick={() => {
                  setLines((l) => [
                    ...l.filter((x) => x.productId !== p.id),
                    { productId: p.id, name: p.name, qty: "1" },
                  ]);
                  setSearch("");
                }}
              />
            ))}
          </List>
        )}
        {lines.length > 0 && (
          <ul className="pui-list pui-list--divided">
            {lines.map((l) => (
              <li key={l.productId} className="flex min-h-16 items-center gap-2 py-2">
                <span className="flex-1">{l.name}</span>
                <CellInput
                  aria-label={`Cantidad ${l.name}`}
                  inputMode="decimal"
                  value={l.qty}
                  onChange={(e) =>
                    setLines((x) =>
                      x.map((y) =>
                        y.productId === l.productId ? { ...y, qty: e.target.value } : y,
                      ),
                    )
                  }
                />
                <IconButton
                  label={`Quitar ${l.name}`}
                  tone="danger"
                  onClick={() => setLines((x) => x.filter((y) => y.productId !== l.productId))}
                >
                  <X aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

function StandingOrders() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const s = useQuery({
    queryKey: ["standing-orders"],
    queryFn: () => api<Standing[]>("/api/standing-orders"),
  });
  const draft = useMutation({
    mutationFn: (id: string) =>
      api<{ id: string }>(`/api/standing-orders/${id}/draft`, { body: {} }),
    onSuccess: (o) => navigate(`/compras/pedidos/${o.id}`),
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  return (
    <Card
      flush
      label="Pedidos fijos"
      title="Pedidos fijos"
      action={
        <Button
          variant="ghost"
          size="sm"
          icon={<Plus aria-hidden />}
          aria-label="Nuevo pedido fijo"
          onClick={() => setCreating(true)}
        >
          Nuevo
        </Button>
      }
    >
      {!s.data?.length ? (
        <p className="px-5 pb-5 text-texto-suave">
          Para el reparto diario (pan, lácteos): una lista que se repite y se ajusta antes de
          mandarla.
        </p>
      ) : (
        <List className="p-2 pt-0">
          {s.data.map((x) => (
            <Row
              key={x.id}
              leading={<IconBubble icon={Repeat} tone="neutro" />}
              title={`${x.supplierName} · ${x.name}`}
              detail={x.lines.map((l) => `${l.name} ${formatQty(l.qty, l.unit)}`).join(" · ")}
              actions={
                <Button variant="secondary" size="sm" onClick={() => draft.mutate(x.id)}>
                  Armar el de hoy
                </Button>
              }
            />
          ))}
        </List>
      )}
      {creating && <StandingForm onClose={() => setCreating(false)} />}
    </Card>
  );
}

/** Pedidos por estado con el detalle al lado (en iPhone, el detalle va en su propia pantalla). */
export function OrdersPage() {
  const can = useCan("build_orders");
  const wide = useWide();
  const navigate = useNavigate();
  const { id } = useParams();
  const [filter, setFilter] = useState(0);
  const statuses = FILTERS[filter]?.[1];
  const list = useQuery({
    queryKey: ["orders", statuses?.join(",") ?? "all"],
    queryFn: () =>
      api<{ items: OrderRow[]; counts: Record<string, number> }>(
        `/api/orders${statuses ? `?status=${statuses.join(",")}` : ""}`,
      ),
    enabled: can,
  });
  if (!can) return <NoPermissionFor perm="build_orders" />;
  const counts = list.data?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const showList = wide || !id;
  return (
    <Page>
      <PurchasesHeader
        actions={
          showList && (
            // Un pedido nuevo se arma desde el sugerido de cada proveedor.
            <Button icon={<Plus aria-hidden />} onClick={() => navigate("/compras/sugerido")}>
              Nuevo pedido
            </Button>
          )
        }
      />
      {showList && (
        <nav className="pui-chips pui-chips--scroll" aria-label="Estados">
          {FILTERS.map(([label, st], i) => {
            const n = st ? st.reduce((a, s) => a + (counts[s] ?? 0), 0) : total;
            // Los estados sin pedidos no se muestran (salvo el elegido): menos para leer.
            if (st && !n && filter !== i) return null;
            return (
              <FilterChip key={label} active={filter === i} count={n} onClick={() => setFilter(i)}>
                {label}
              </FilterChip>
            );
          })}
        </nav>
      )}
      <SplitView
        open={Boolean(id)}
        columns="lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
        list={
          <>
            {list.isPending ? (
              <SkeletonList />
            ) : list.isError ? (
              <ErrorState onRetry={() => list.refetch()} />
            ) : !list.data.items.length ? (
              <EmptyState
                title="No hay pedidos acá"
                body="Armalos desde el pedido sugerido."
                action={
                  <Button variant="secondary" onClick={() => navigate("/compras/sugerido")}>
                    Ver el pedido sugerido
                  </Button>
                }
              />
            ) : (
              <List card label="Pedidos">
                {list.data.items.map((o) => (
                  <Row
                    key={o.id}
                    onClick={() => navigate(`/compras/pedidos/${o.id}`)}
                    selected={id === o.id}
                    title={o.supplierName}
                    detail={[
                      `Pedido ${orderNumber(o.number)}`,
                      o.expectedOn
                        ? `entrega ${shortDate(o.expectedOn)}`
                        : o.sentAt
                          ? `enviado ${shortDate(o.sentAt.slice(0, 10))}`
                          : `armado ${shortDate(o.createdAt.slice(0, 10))}`,
                      plural(o.lineCount, "producto", "productos"),
                    ].join(" · ")}
                    trailing={o.totalCents !== undefined ? formatMoney(o.totalCents) : undefined}
                    trailingDetail={
                      <Chip tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Chip>
                    }
                  />
                ))}
              </List>
            )}
            <StandingOrders />
          </>
        }
        detail={
          id && (
            <DetailPanel
              label="Detalle del pedido"
              backLabel="Pedidos"
              onBack={() => navigate("/compras/pedidos")}
            >
              <OrderView key={id} id={id} />
            </DetailPanel>
          )
        }
      />
    </Page>
  );
}
