import {
  creditReceiptText,
  formatDate,
  formatMoney,
  formatTime,
  METHOD_LABEL,
  parseMoney,
  plural,
  statementText,
  TERMS_LABEL,
  toDateStr,
  todayAR,
  waLink,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, MessageCircle, Plus, Search, Share2, Undo2, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useGrant, useMe } from "../../app/session";
import { useRegister } from "../../cash/useRegister";
import { ApiError, api, downloadFile } from "../../data/api";
import { collectCreditLocal, saveCustomerLocal } from "../../data/customers";
import { localDb } from "../../data/db";
import { useLocalPriceLists } from "../../data/priceLists";
import { useSettings } from "../../data/settings";
import { Avatar } from "../../ui/Avatar";
import { Button, IconButton, LinkButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Checkbox } from "../../ui/Checkbox";
import { Chip, FilterChip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { DetailPanel, SplitView } from "../../ui/DetailPanel";
import { SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { keepMoney } from "../../ui/Money";
import { MoreFields } from "../../ui/MoreFields";
import { Notice } from "../../ui/Notice";
import { NumPad } from "../../ui/NumPad";
import { Page, PageHeader } from "../../ui/Page";
import { Progress } from "../../ui/Progress";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { Stat, Stats } from "../../ui/Stat";
import { EmptyState, ErrorState, Skeleton, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";

type Customer = {
  id: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  balanceCents: number;
  creditLimitCents: number;
  overdueCents: number;
  oldestDebtDays: number | null;
  overLimit: boolean;
  lastMovementAt: string | null;
};
type Totals = {
  inTheStreetCents: number;
  collectedThisMonthCents: number;
  overdueCents: number;
  overdueCustomers: number;
};
type Movement = {
  id: string;
  kind: string;
  label: string;
  amountCents: number;
  balanceCents: number;
  at: string;
  dueOn: string | null;
  openCents: number | null;
  reversed: boolean;
  by: string | null;
  method: string | null;
};
type Detail = Customer & {
  priceListId?: string | null;
  address: string | null;
  dni: string | null;
  terms: "weekly" | "biweekly" | "30d" | "month_end";
  availableCents: number;
  movements: Movement[];
};

const FILTERS = [
  ["debt", "Con deuda"],
  ["overdue", "Vencidos"],
  ["over_limit", "Sobre el límite"],
  ["all", "Todos"],
] as const;

const EMPTY = {
  debt: "Nadie te debe nada",
  overdue: "No hay fiado vencido",
  over_limit: "Nadie pasó su límite",
} as const;

const money = (c: number) => (c < 0 ? `−${formatMoney(-c)}` : formatMoney(c));
const when = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return toDateStr(d) === todayAR() ? `hoy ${formatTime(d)}` : formatDate(d).slice(0, 5);
};

function statusChip(c: Customer) {
  if (c.balanceCents < 0) return <Chip tone="ok">A favor</Chip>;
  if (c.overLimit) return <Chip tone="peligro">Sobre el límite</Chip>;
  if (c.overdueCents > 0) return <Chip tone="alerta">Vencido</Chip>;
  if (c.balanceCents > 0) return <Chip tone="neutro">Al día</Chip>;
  return null;
}

/** Ficha nueva o edición: nombre, apodo, teléfono, dirección, DNI, límite y plazo. */
export function CustomerForm({
  customer,
  onClose,
}: {
  customer?: Detail | null;
  onClose: (id?: string) => void;
}) {
  const me = useMe();
  const qc = useQueryClient();
  const canLimit = useGrant("credit_over_limit") === "allow";
  const canPrice = useGrant("change_prices") === "allow";
  const lists = useLocalPriceLists(useSettings().features.priceLists);
  const [f, setF] = useState({
    priceListId: customer?.priceListId ?? "",
    name: customer?.name ?? "",
    nickname: customer?.nickname ?? "",
    phone: customer?.phone ?? "",
    address: customer?.address ?? "",
    dni: customer?.dni ?? "",
    limit: customer ? String(customer.creditLimitCents / 100) : "",
    terms: customer?.terms ?? "30d",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sin sesión");
      setError(null);
      return saveCustomerLocal(me.member.id, customer?.id ?? null, {
        name: f.name.trim(),
        nickname: f.nickname.trim() || null,
        phone: f.phone.trim() || null,
        address: f.address.trim() || null,
        dni: f.dni.trim() || null,
        terms: f.terms as Detail["terms"],
        ...(canLimit ? { creditLimitCents: parseMoney(f.limit || "0") ?? 0 } : {}),
        ...(canPrice && lists.length ? { priceListId: f.priceListId || null } : {}),
      });
    },
    onSuccess: async (id) => {
      setTimeout(() => void qc.invalidateQueries({ queryKey: ["customers"] }), 800);
      setTimeout(() => void qc.invalidateQueries({ queryKey: ["customer", id] }), 800);
      onClose(id);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "No se pudo guardar."),
  });
  return (
    <Sheet
      open
      onClose={() => onClose()}
      title={customer ? "Editar cliente" : "Nuevo cliente"}
      error={error}
      footer={
        <Button
          disabled={!f.name.trim()}
          busy={save.isPending}
          busyLabel="Guardando…"
          onClick={() => save.mutate()}
        >
          Guardar
        </Button>
      }
    >
      <div className="pui-form">
        <TextField
          label="Nombre"
          value={f.name}
          onChange={set("name")}
          placeholder="Rosa Giménez"
        />
        <TextField label="Teléfono" inputMode="tel" value={f.phone} onChange={set("phone")} />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Límite"
            inputMode="decimal"
            value={f.limit}
            onChange={set("limit")}
            disabled={!canLimit}
            hint={canLimit ? undefined : "Lo cambia un encargado o el dueño."}
          />
          <SelectField label="Plazo" value={f.terms} onChange={set("terms")}>
            {Object.entries(TERMS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
        </div>
        {lists.length > 0 && (
          <SelectField
            label="Lista de precios"
            value={f.priceListId}
            onChange={set("priceListId")}
            disabled={!canPrice}
            hint={
              canPrice
                ? "En Vender, al elegir este cliente la venta pasa a su lista."
                : "La asigna un encargado o el dueño."
            }
          >
            <option value="">Minorista</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectField>
        )}
        <MoreFields open={Boolean(f.nickname || f.address || f.dni || error?.includes("DNI"))}>
          <TextField label="Apodo" value={f.nickname} onChange={set("nickname")} />
          <TextField label="Dirección" value={f.address} onChange={set("address")} />
          <TextField label="DNI" inputMode="numeric" value={f.dni} onChange={set("dni")} />
        </MoreFields>
      </div>
    </Sheet>
  );
}

/** Cobrar fiado: monto, medio (el efectivo entra a la caja del turno) y a qué deudas se aplica. */
export function CollectSheet({ customer, onClose }: { customer: Detail; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const reg = useRegister();
  const [typed, setTyped] = useState("");
  const [method, setMethod] = useState<"cash" | "transfer" | "debit" | "credit">("cash");
  const [mode, setMode] = useState<"oldest" | "pick">("oldest");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [receipt, setReceipt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const amount = Number(typed || "0") * 100;
  const open = customer.movements.filter((m) => (m.openCents ?? 0) > 0).reverse();
  // No se cobra más de lo que debe: un dedo de más no deja "saldo a favor" por error.
  const owed = Math.max(0, customer.balanceCents);
  const tooMuch = amount > owed;
  const amountHint = tooMuch
    ? `Debe ${formatMoney(owed)}: no se puede cobrar más que eso.`
    : typed && amount <= 0
      ? "Poné cuánto paga."
      : null;
  const pay = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sin sesión");
      if (amount <= 0) throw new Error("Tipeá cuánto paga.");
      if (amount > owed)
        throw new Error(`Debe ${formatMoney(owed)}: no se puede cobrar más que eso.`);
      if (method === "cash" && !reg.shift) throw new Error("Abrí la caja para cobrar en efectivo.");
      await collectCreditLocal(me.member.id, {
        customerId: customer.id,
        amountCents: amount,
        method,
        shiftId: reg.shift?.id ?? null,
        applyTo: mode === "pick" && picked.size ? [...picked] : "oldest",
      });
      return creditReceiptText({
        businessName: me.business?.name ?? "",
        customerName: customer.name,
        amountCents: amount,
        methodLabel: METHOD_LABEL[method],
        at: new Date(),
        balanceAfterCents: customer.balanceCents - amount,
      });
    },
    onSuccess: (text) => {
      setReceipt(text);
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ["customers"] });
        void qc.invalidateQueries({ queryKey: ["customer", customer.id] });
      }, 1000);
    },
    onError: (e) => setError((e as Error).message),
  });
  if (receipt) {
    return (
      <Sheet
        open
        onClose={onClose}
        title="Pago registrado"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
                if (nav.share) void nav.share({ title: "Recibo", text: receipt }).catch(() => {});
                else window.print();
              }}
            >
              Compartir o imprimir
            </Button>
            {customer.phone ? (
              <LinkButton
                href={waLink(customer.phone, receipt)}
                target="_blank"
                rel="noreferrer"
                icon={<MessageCircle aria-hidden />}
              >
                Mandar por WhatsApp
              </LinkButton>
            ) : (
              <Button onClick={onClose}>Listo</Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <section aria-label="Recibo" className="pui-card pui-card--fog">
            <pre className="m-0 font-sans whitespace-pre-wrap">{receipt}</pre>
          </section>
          {!customer.phone && (
            <p className="text-texto-suave">Sin teléfono cargado: el recibo se manda a mano.</p>
          )}
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="Cobrar fiado"
      error={error}
      footer={
        <Button
          className="flex-1"
          size="lg"
          disabled={!amount || tooMuch}
          busy={pay.isPending}
          busyLabel="Registrando el pago…"
          onClick={() => pay.mutate()}
        >
          Registrar pago y dar recibo
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <Avatar name={customer.name} />
          <div className="min-w-0">
            <div className="font-semibold">{customer.name}</div>
            <div className="text-sm text-texto-suave">Debe {money(customer.balanceCents)}</div>
          </div>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-sm text-texto-suave">Paga</span>
          <output
            aria-label="Paga"
            className={cx("pui-money pui-money--hero", !amount && "text-texto-apagado")}
          >
            {formatMoney(amount)}
          </output>
          {amountHint ? (
            <div role="alert" className="font-semibold text-peligro">
              {keepMoney(amountHint)}
            </div>
          ) : (
            <div className="text-texto-suave">
              Queda debiendo{" "}
              <output
                aria-label="Queda debiendo"
                className={cx(
                  "pui-money",
                  customer.balanceCents - amount === 0 ? "text-exito" : "text-texto",
                )}
              >
                {money(customer.balanceCents - amount)}
              </output>
            </div>
          )}
          {amount !== owed && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => setTyped(String(Math.floor(owed / 100)))}
            >
              Paga todo
            </Button>
          )}
        </div>
        <div data-keypad>
          <NumPad
            onKey={(k) =>
              setTyped((t) =>
                k === "back"
                  ? t.slice(0, -1)
                  : k === ","
                    ? t
                    : (t + k).replace(/^0+/, "").slice(0, 9),
              )
            }
          />
        </div>
        <fieldset className="pui-chips m-0 border-0 p-0" aria-label="Medio de pago">
          <legend className="pui-field__label mb-2 p-0">Con qué paga</legend>
          <FilterChip active={method === "cash"} onClick={() => setMethod("cash")}>
            Efectivo
          </FilterChip>
          <FilterChip active={method === "transfer"} onClick={() => setMethod("transfer")}>
            Transferencia o QR
          </FilterChip>
          {/* Débito y crédito por separado: el recibo y la caja dicen cuál fue. */}
          <FilterChip active={method === "debit"} onClick={() => setMethod("debit")}>
            Débito
          </FilterChip>
          <FilterChip active={method === "credit"} onClick={() => setMethod("credit")}>
            Crédito
          </FilterChip>
        </fieldset>
        {method === "cash" &&
          (reg.shift ? (
            <p className="-mt-2 text-sm text-texto-suave">
              El efectivo entra a la caja del turno de {reg.cashierName ?? "hoy"}.
            </p>
          ) : (
            <Notice tone="warn">La caja está cerrada: abrila para cobrar en efectivo.</Notice>
          ))}
        {open.length > 1 && (
          <div className="flex flex-col gap-2">
            <span className="pui-field__label">Se descuenta de</span>
            <Segmented
              label="Se aplica a"
              fill
              value={mode}
              onChange={setMode}
              options={[
                { id: "oldest", label: "Lo más viejo" },
                { id: "pick", label: "Elegir tickets" },
              ]}
            />
            {mode === "pick" && (
              <div className="flex flex-col">
                {open.map((m) => (
                  <Checkbox
                    key={m.id}
                    label={`${formatDate(new Date(m.at)).slice(0, 5)} · ${m.label} · ${formatMoney(m.openCents ?? 0)}`}
                    showLabel
                    checked={picked.has(m.id)}
                    onChange={(v) =>
                      setPicked((s) => {
                        const n = new Set(s);
                        if (v) n.add(m.id);
                        else n.delete(m.id);
                        return n;
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function CustomerView({ id, onEdit }: { id: string; onEdit: (d: Detail) => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const canReverse = useGrant("credit_over_limit") === "allow";
  const [collecting, setCollecting] = useState(false);
  const q = useQuery({
    queryKey: ["customer", id],
    queryFn: async () => {
      try {
        return await api<Detail>(`/api/customers/${id}`);
      } catch (err) {
        // Recién creado (todavía viaja por la cola) o sin internet: la copia local.
        const local = id ? await localDb().customers.get(id) : undefined;
        if (!local) throw err;
        return {
          ...local,
          address: null,
          dni: null,
          availableCents: Math.max(0, local.creditLimitCents - local.balanceCents),
          movements: [],
          overLimit: local.balanceCents > local.creditLimitCents,
          local: true,
        } as unknown as Detail;
      }
    },
  });
  const reverse = useMutation({
    mutationFn: (entryId: string) =>
      api(`/api/customers/${id}/ledger/${entryId}/reverse`, {
        body: { reason: "Anulado desde la ficha" },
      }),
    onSuccess: async () => {
      toast({ text: "Movimiento anulado con un contramovimiento" });
      await qc.invalidateQueries({ queryKey: ["customer", id] });
      await qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo anular.", tone: "error" }),
  });
  if (q.isPending) return <SkeletonList rows={5} />;
  if (q.isError)
    return <ErrorState message="La ficha se ve con conexión." onRetry={() => q.refetch()} />;
  const c = q.data;
  const open = c.movements.filter((m) => (m.openCents ?? 0) > 0).reverse();
  const share = () => {
    const text = statementText({
      businessName: me?.business?.name ?? "",
      customerName: c.name,
      asOf: todayAR(),
      balanceCents: c.balanceCents,
      overdueCents: c.overdueCents,
      open: open.map((m) => ({ date: toDateStr(new Date(m.at)), openCents: m.openCents ?? 0 })),
    });
    window.open(waLink(c.phone, text), "_blank", "noopener");
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <Avatar name={c.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="pui-title">{c.name}</h2>
          <div className="text-texto-suave">
            {[c.nickname && `“${c.nickname}”`, c.phone, c.address].filter(Boolean).join(" · ") ||
              "Sin teléfono cargado"}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => onEdit(c)}>
          Editar
        </Button>
      </div>
      <Card tone="soft" label="Saldo" className="gap-3">
        <div className="flex items-start justify-between gap-3">
          <span className="text-texto-suave">{c.balanceCents < 0 ? "Saldo a favor" : "Debe"}</span>
          {statusChip(c)}
        </div>
        <span
          className={cx(
            "pui-money pui-money--hero -mt-2",
            c.balanceCents < 0 ? "text-exito" : c.overdueCents > 0 && "text-peligro",
          )}
        >
          {formatMoney(Math.abs(c.balanceCents))}
        </span>
        {c.creditLimitCents > 0 && c.balanceCents > 0 && (
          <Progress
            label="Límite usado"
            value={Math.min(c.balanceCents, c.creditLimitCents)}
            max={c.creditLimitCents}
          />
        )}
        <div className="text-sm text-texto-suave">
          {keepMoney(
            c.creditLimitCents <= 0
              ? "Sin límite de fiado: se autoriza cada vez"
              : c.availableCents > 0
                ? `Puede fiar ${formatMoney(c.availableCents)} más, de un límite de ${formatMoney(c.creditLimitCents)}`
                : `Llegó al límite de ${formatMoney(c.creditLimitCents)}`,
          )}
        </div>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          className="min-w-40 flex-1"
          onClick={() => setCollecting(true)}
          disabled={c.balanceCents <= 0}
        >
          Cobrar fiado
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="min-w-40 flex-1"
          icon={<Share2 aria-hidden />}
          onClick={share}
        >
          Compartir estado
        </Button>
      </div>
      <dl className="pui-dl">
        <div>
          <dt>Vencido</dt>
          <dd className={cx(c.overdueCents > 0 && "text-peligro")}>
            {c.overdueCents > 0 ? formatMoney(c.overdueCents) : "Nada"}
          </dd>
        </div>
        {c.oldestDebtDays != null && (
          <div>
            <dt>Deuda más vieja</dt>
            <dd>{plural(c.oldestDebtDays, "día", "días")}</dd>
          </div>
        )}
        <div>
          <dt>Plazo</dt>
          <dd>{TERMS_LABEL[c.terms]}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-1">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <h3 className="pui-title pui-title--xs">Cuenta corriente</h3>
          {c.movements.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Download aria-hidden />}
              onClick={() =>
                downloadFile(
                  `/api/customers/${c.id}/statement.pdf`,
                  `estado-de-cuenta-${c.name.toLowerCase().replace(/\s+/g, "-")}.pdf`,
                ).catch(() =>
                  toast({ text: "No se pudo descargar. Probá de nuevo.", tone: "error" }),
                )
              }
            >
              PDF
            </Button>
          )}
        </div>
        {c.movements.length === 0 ? (
          <p className="text-texto-suave">Sin movimientos todavía.</p>
        ) : (
          <ul className="pui-list pui-list--divided" aria-label="Movimientos">
            {c.movements.map((m) => (
              <li key={m.id} className="flex min-h-14 items-center gap-3 py-2.5">
                <span className={cx("min-w-0 flex-1", m.reversed && "text-texto-suave")}>
                  <span className={cx("block font-medium", m.reversed && "line-through")}>
                    {m.label}
                    {m.method && m.kind === "payment"
                      ? ` · ${METHOD_LABEL[m.method as keyof typeof METHOD_LABEL] ?? m.method}`
                      : ""}
                  </span>
                  <span className="block text-sm text-texto-suave">
                    {[
                      when(m.at),
                      m.reversed && "anulado",
                      m.openCents != null &&
                        m.openCents > 0 &&
                        m.openCents < m.amountCents &&
                        `falta pagar ${formatMoney(m.openCents)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span
                    className={cx(
                      "tnum font-semibold",
                      m.reversed
                        ? "text-texto-suave line-through"
                        : m.amountCents < 0 && "text-exito",
                    )}
                  >
                    {money(m.amountCents)}
                  </span>
                  <span className="tnum text-sm text-texto-suave">
                    saldo {money(m.balanceCents)}
                  </span>
                </span>
                {canReverse && !m.reversed && m.kind !== "reversal" && (
                  <IconButton
                    label={`Anular ${m.label} del ${formatDate(new Date(m.at)).slice(0, 5)}`}
                    size="sm"
                    onClick={async () => {
                      const ok = await askConfirm({
                        title: `¿Anular ${m.label.toLowerCase()}?`,
                        body: `Son ${money(Math.abs(m.amountCents))} del ${formatDate(new Date(m.at))}. Queda anotado en la cuenta con un movimiento que lo compensa.`,
                        confirm: "Anular",
                        danger: true,
                      });
                      if (ok) reverse.mutate(m.id);
                    }}
                  >
                    <Undo2 aria-hidden />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {collecting && <CollectSheet customer={c} onClose={() => setCollecting(false)} />}
    </div>
  );
}

/** Clientes y fiado: plata en la calle, lista con filtros y ficha con la cuenta corriente. */
export function CustomersPage() {
  const can = useCan("sell");
  const wide = useWide();
  const navigate = useNavigate();
  const { id } = useParams();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("debt");
  const [term, setTerm] = useState("");
  const [form, setForm] = useState<{ c: Detail | null } | null>(null);
  const q = useQuery({
    queryKey: ["customers", filter, term],
    queryFn: () =>
      api<{ items: Customer[]; totals: Totals }>(
        `/api/customers?filter=${filter}${term ? `&q=${encodeURIComponent(term)}` : ""}`,
      ),
    enabled: can,
  });
  const counts = useQuery({
    queryKey: ["customers", "counts"],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          FILTERS.map(
            async ([f]) =>
              [
                f,
                (await api<{ items: Customer[] }>(`/api/customers?filter=${f}`)).items.length,
              ] as const,
          ),
        ),
      ),
    enabled: can,
  });
  if (!can) return <NoPermissionFor perm="sell" />;
  const t = q.data?.totals;
  const list = (
    <>
      <PageHeader
        root
        title="Clientes y fiado"
        // Con la ficha abierta, la principal es "Cobrar fiado": esta pasa a secundaria.
        actions={
          <Button
            variant={id ? "outline" : "primary"}
            icon={<Plus aria-hidden />}
            onClick={() => setForm({ c: null })}
          >
            Nuevo cliente
          </Button>
        }
      />
      {t ? (
        <Stats>
          <Stat
            label="Plata en la calle"
            value={formatMoney(t.inTheStreetCents)}
            className="max-sm:col-span-full"
          />
          <Stat
            label="Vencido"
            value={formatMoney(t.overdueCents)}
            tone={t.overdueCents > 0 ? "peligro" : undefined}
            detail={
              t.overdueCustomers ? plural(t.overdueCustomers, "cliente", "clientes") : "Al día"
            }
          />
          <Stat label="Cobrado este mes" value={formatMoney(t.collectedThisMonthCents)} />
        </Stats>
      ) : (
        q.isPending && <Skeleton className="h-24" />
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchField
          label="Buscar cliente"
          value={term}
          onChange={setTerm}
          className="w-full lg:order-last lg:ml-auto lg:w-64"
        />
        <div className="pui-chips">
          {FILTERS.map(([f, label]) => (
            <FilterChip
              key={f}
              active={filter === f}
              count={counts.data?.[f]}
              onClick={() => setFilter(f)}
            >
              {label}
            </FilterChip>
          ))}
        </div>
      </div>
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState
          message="La lista de clientes se ve con conexión. Para fiar, buscá al cliente desde Vender."
          onRetry={() => q.refetch()}
        />
      ) : !q.data.items.length ? (
        term ? (
          <EmptyState
            icon={<Search />}
            title={`Nadie se llama “${term}”`}
            body={filter === "all" ? undefined : "Buscaste dentro de un filtro."}
            action={
              filter === "all" ? (
                <Button onClick={() => setForm({ c: null })}>Nuevo cliente</Button>
              ) : (
                <Button variant="secondary" onClick={() => setFilter("all")}>
                  Buscar en todos
                </Button>
              )
            }
          />
        ) : filter === "all" ? (
          <EmptyState
            icon={<Users />}
            title="Todavía no hay clientes"
            body="Cargalos para fiarles y llevar la cuenta de cada uno."
            action={<Button onClick={() => setForm({ c: null })}>Nuevo cliente</Button>}
          />
        ) : (
          <EmptyState
            icon={<Users />}
            title={EMPTY[filter]}
            action={
              <Button variant="secondary" onClick={() => setFilter("all")}>
                Ver todos los clientes
              </Button>
            }
          />
        )
      ) : (
        <List card label="Clientes">
          {q.data.items.map((c) => (
            <Row
              key={c.id}
              onClick={() => navigate(`/clientes/${c.id}`)}
              selected={id === c.id}
              leading={<Avatar name={c.name} />}
              title={c.name}
              detail={[
                c.oldestDebtDays != null
                  ? `debe hace ${plural(c.oldestDebtDays, "día", "días")}`
                  : c.phone,
                // En el celular, con deuda, alcanza con cuánto hace que debe.
                (wide || c.oldestDebtDays == null) &&
                  (c.lastMovementAt
                    ? `último movimiento ${when(c.lastMovementAt)}`
                    : "sin movimientos"),
              ]
                .filter(Boolean)
                .join(" · ")}
              trailing={
                <span className={cx(c.balanceCents < 0 && "text-exito")}>
                  {money(c.balanceCents)}
                </span>
              }
              trailingDetail={
                (wide || c.overdueCents > 0 || c.overLimit || c.balanceCents < 0) && statusChip(c)
              }
            />
          ))}
        </List>
      )}
    </>
  );
  return (
    <Page>
      <SplitView
        open={Boolean(id)}
        list={list}
        detail={
          id && (
            <DetailPanel
              label="Ficha del cliente"
              backLabel="Clientes y fiado"
              onBack={() => navigate("/clientes")}
            >
              <CustomerView key={id} id={id} onEdit={(c) => setForm({ c })} />
            </DetailPanel>
          )
        }
      />
      {form && (
        <CustomerForm
          customer={form.c}
          onClose={(newId) => {
            setForm(null);
            if (newId && !form.c) {
              // El recién creado no tiene deuda: con el filtro "Con deuda" no se vería.
              setFilter("all");
              navigate(`/clientes/${newId}`);
            }
          }}
        />
      )}
    </Page>
  );
}
