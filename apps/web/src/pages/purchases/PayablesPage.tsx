import {
  formatDate,
  formatMoney,
  PAYABLE_KIND,
  PAYABLE_STATE,
  type PayableKind,
  type PayableState,
  parseMoney,
  todayAR,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { NoPermissionFor } from "../../app/guards";
import { useGrant, useMe } from "../../app/session";
import { addCashMoveLocal } from "../../cash/local";
import { useRegister } from "../../cash/useRegister";
import { ApiError, api } from "../../data/api";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip, FilterChip } from "../../ui/Chip";
import { SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { PhotoButton } from "../../ui/PhotoButton";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { Stat, Stats } from "../../ui/Stat";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { PurchasesHeader } from "./PurchasesTabs";
import type { Supplier } from "./SuppliersPage";

type Item = {
  id: string;
  supplierId: string;
  supplierName: string;
  kind: PayableKind;
  number: string | null;
  issuedOn: string;
  dueOn: string | null;
  amountCents: number;
  paidCents: number;
  pendingCents: number;
  state: PayableState;
};
type Summary = {
  dueThisWeekCents: number;
  overdueCents: number;
  creditNotesCents: number;
  totalCents: number;
  bySupplier: { supplierId: string; name: string; cents: number }[];
};

const short = (d: string | null) => (d ? formatDate(d).slice(0, 5) : "—");

function PaySheet({
  item,
  credits,
  onClose,
}: {
  item: Item;
  credits: Item[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const me = useMe();
  const reg = useRegister();
  const [method, setMethod] = useState<"transfer" | "cash" | "other">("transfer");
  const [amount, setAmount] = useState(String(item.pendingCents / 100).replace(".", ","));
  const [note, setNote] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cents = parseMoney(amount) ?? 0;
  const done = async () => {
    await qc.invalidateQueries({ queryKey: ["payables"] });
    await qc.invalidateQueries({ queryKey: ["suppliers"] });
    onClose();
  };
  const pay = useMutation({
    mutationFn: async () => {
      if (cents <= 0 || cents > item.pendingCents)
        throw new Error("El monto tiene que ser mayor a cero y no pasarse de lo que falta.");
      if (method === "cash") {
        if (!reg.shift || !me)
          throw new Error("Para pagar en efectivo, abrí la caja en este dispositivo.");
        await addCashMoveLocal(me.member.id, {
          shiftId: reg.shift.id,
          kind: "supplier_payment",
          amountCents: cents,
          reason: `Pago a ${item.supplierName}`,
          invoiceId: item.id,
          note: note || null,
        });
        return;
      }
      await api(`/api/payables/${item.id}/pay`, {
        body: { method, amountCents: cents, note: note || null, photoId },
      });
    },
    onSuccess: async () => {
      toast({ text: method === "cash" ? "Pago registrado: salió de la caja" : "Pago registrado" });
      await done();
    },
    onError: (e) =>
      setError(e instanceof ApiError || e instanceof Error ? e.message : "No se pudo registrar."),
  });
  const apply = useMutation({
    mutationFn: (creditNoteId: string) =>
      api(`/api/payables/${item.id}/apply-credit`, { body: { creditNoteId } }),
    onSuccess: async () => {
      toast({ text: "Nota de crédito aplicada" });
      await done();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo aplicar."),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Registrar pago"
      error={error}
      footer={
        <Button busy={pay.isPending} onClick={() => pay.mutate()}>
          Registrar pago
        </Button>
      }
    >
      <div className="pui-form">
        <div className="flex items-center gap-3">
          <Avatar name={item.supplierName} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{item.supplierName}</span>
            <span className="block text-sm text-texto-suave">
              {PAYABLE_KIND[item.kind]} {item.number ?? ""}
              {item.dueOn ? ` · vence ${short(item.dueOn)}` : ""}
            </span>
          </span>
          <span className="pui-money text-xl">{formatMoney(item.pendingCents)}</span>
        </div>
        <div className="pui-chips">
          <FilterChip active={method === "transfer"} onClick={() => setMethod("transfer")}>
            Transferencia
          </FilterChip>
          <FilterChip active={method === "cash"} onClick={() => setMethod("cash")}>
            Efectivo de {reg.registerName || "la caja"}
          </FilterChip>
          <FilterChip active={method === "other"} onClick={() => setMethod("other")}>
            Otro
          </FilterChip>
        </div>
        {method === "cash" && !reg.shift && (
          <Notice tone="warn">
            La caja de este dispositivo está cerrada: abrila para pagar en efectivo.
          </Notice>
        )}
        <TextField
          label="Monto"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <TextField
          label="Nota"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Banco, número de operación…"
        />
        {method !== "cash" && (
          <PhotoButton value={photoId} onChange={setPhotoId} label="Comprobante" />
        )}
        {credits.length > 0 && (
          <div className="flex flex-col gap-2 rounded-card bg-neutro p-4">
            <span className="font-semibold">Notas de crédito a favor</span>
            {credits.map((c) => (
              <div key={c.id} className="flex items-center gap-2">
                <span className="flex-1">
                  {c.number ?? "Sin número"} · {formatMoney(-c.pendingCents)}
                </span>
                <Button variant="secondary" size="sm" onClick={() => apply.mutate(c.id)}>
                  Aplicar
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function NewPayable({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<Supplier[]>("/api/suppliers"),
  });
  const [f, setF] = useState({
    supplierId: "",
    kind: "invoice" as PayableKind,
    number: "",
    issuedOn: todayAR(),
    dueOn: "",
    amount: "",
  });
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () =>
      api("/api/payables", {
        body: {
          supplierId: f.supplierId,
          kind: f.kind,
          number: f.number || null,
          issuedOn: f.issuedOn,
          dueOn: f.dueOn || null,
          amountCents: parseMoney(f.amount) ?? 0,
          photoId,
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["payables"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo guardar."),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Cargar comprobante"
      error={error}
      footer={
        <Button
          disabled={!f.supplierId || !(parseMoney(f.amount) ?? 0)}
          busy={save.isPending}
          onClick={() => save.mutate()}
        >
          Guardar comprobante
        </Button>
      }
    >
      <div className="pui-form">
        <SelectField label="Proveedor" value={f.supplierId} onChange={set("supplierId")}>
          <option value="">Elegí</option>
          {(suppliers.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <div className="pui-chips">
          {(Object.keys(PAYABLE_KIND) as PayableKind[]).map((k) => (
            <FilterChip
              key={k}
              active={f.kind === k}
              onClick={() => setF((x) => ({ ...x, kind: k }))}
            >
              {PAYABLE_KIND[k]}
            </FilterChip>
          ))}
        </div>
        <TextField
          label="Número"
          value={f.number}
          onChange={set("number")}
          placeholder="A-0003-00012345"
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Fecha" type="date" value={f.issuedOn} onChange={set("issuedOn")} />
          {f.kind !== "credit_note" && (
            <TextField label="Vence" type="date" value={f.dueOn} onChange={set("dueOn")} />
          )}
        </div>
        <TextField label="Monto" inputMode="decimal" value={f.amount} onChange={set("amount")} />
        <PhotoButton value={photoId} onChange={setPhotoId} label="Foto del comprobante" />
      </div>
    </Sheet>
  );
}

/** Facturas y pagos: agenda de vencimientos, saldo por proveedor y pagos. */
export function PayablesPage() {
  const can = useGrant("view_costs") === "allow";
  const [view, setView] = useState<"pending" | "paid">("pending");
  const [paying, setPaying] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const q = useQuery({
    queryKey: ["payables", view],
    queryFn: () => api<{ items: Item[]; summary: Summary }>(`/api/payables?view=${view}`),
    enabled: can,
  });
  if (!can) return <NoPermissionFor perm="view_costs" />;
  const s = q.data?.summary;
  const credits = (q.data?.items ?? []).filter(
    (i) => i.kind === "credit_note" && i.pendingCents < 0,
  );
  return (
    <Page>
      <PurchasesHeader
        actions={
          <Button icon={<Plus aria-hidden />} onClick={() => setCreating(true)}>
            Cargar comprobante
          </Button>
        }
      />
      {s && (
        <Stats>
          <Stat label="A pagar" value={formatMoney(s.totalCents)} />
          <Stat label="Vence esta semana" value={formatMoney(s.dueThisWeekCents)} />
          <Stat
            label="Vencido"
            value={formatMoney(s.overdueCents)}
            tone={s.overdueCents ? "peligro" : undefined}
          />
          <Stat label="Notas de crédito" value={formatMoney(s.creditNotesCents)} />
        </Stats>
      )}
      <Segmented
        label="Comprobantes"
        className="self-start"
        options={[
          { id: "pending", label: "Pendientes" },
          { id: "paid", label: "Pagadas" },
        ]}
        value={view}
        onChange={setView}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {q.isPending ? (
          <SkeletonList />
        ) : q.isError ? (
          <ErrorState onRetry={() => q.refetch()} />
        ) : !q.data.items.length ? (
          <EmptyState
            title={view === "pending" ? "No hay nada para pagar" : "Todavía no hay pagos"}
            body="Cargá la factura o el remito del proveedor para llevar lo que le debés."
          />
        ) : (
          <List card label="Comprobantes">
            {q.data.items.map((i) => (
              <Row
                key={i.id}
                leading={<Avatar name={i.supplierName} />}
                title={i.supplierName}
                detail={
                  <>
                    <span className="block">
                      {[
                        `${PAYABLE_KIND[i.kind]} ${i.number ?? ""}`.trim(),
                        i.kind !== "credit_note" && i.dueOn
                          ? `vence ${short(i.dueOn)}`
                          : short(i.issuedOn),
                      ].join(" · ")}
                    </span>
                    <Chip className="mt-1.5" tone={PAYABLE_STATE[i.state].tone}>
                      {PAYABLE_STATE[i.state].label}
                    </Chip>
                  </>
                }
                trailing={formatMoney(view === "paid" ? i.amountCents : i.pendingCents)}
                actions={
                  view === "pending" &&
                  i.kind !== "credit_note" && (
                    <Button variant="secondary" size="sm" onClick={() => setPaying(i)}>
                      Registrar pago
                    </Button>
                  )
                }
              />
            ))}
          </List>
        )}
        {s && s.bySupplier.length > 0 && (
          <Card as="aside" title="Saldo por proveedor" className="gap-1">
            <dl className="pui-dl">
              {s.bySupplier.map((b) => (
                <div key={b.supplierId}>
                  <dt className="text-texto">{b.name}</dt>
                  <dd className="tnum">{formatMoney(b.cents)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        )}
      </div>
      {paying && (
        <PaySheet
          item={paying}
          credits={credits.filter((c) => c.supplierId === paying.supplierId)}
          onClose={() => setPaying(null)}
        />
      )}
      {creating && <NewPayable onClose={() => setCreating(false)} />}
    </Page>
  );
}
