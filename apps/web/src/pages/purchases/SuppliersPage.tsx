import { formatDate, formatMoney, formatQty, ORDER_STATUS, plural } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Star } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { Avatar } from "../../ui/Avatar";
import { Button, IconButton } from "../../ui/Button";
import { Chip, FilterChip } from "../../ui/Chip";
import { DetailPanel, SplitView } from "../../ui/DetailPanel";
import { SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { Sheet } from "../../ui/Sheet";
import { Stat } from "../../ui/Stat";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { useWide } from "../../ui/useMedia";
import {
  type SupplierLink,
  SupplierLinkSheet,
  useCanLinkSuppliers,
} from "../products/SupplierLinkSheet";
import { PurchasesHeader } from "./PurchasesTabs";

export type Supplier = {
  id: string;
  name: string;
  legalName: string | null;
  cuit: string | null;
  category: string | null;
  contactName: string | null;
  whatsapp: string | null;
  email: string | null;
  channel: "whatsapp" | "manual" | "wholesale";
  orderDays: number[] | null;
  deliveryDays: number[] | null;
  scheduleNote: string | null;
  minOrderCents: number | null;
  paymentTermsDays: number | null;
  balanceCents?: number;
  lastOrderAt: string | null;
};

type SupplierDetail = Supplier & {
  products: {
    productId: string;
    name: string;
    supplierCode: string | null;
    packQty: number | null;
    isPrimary: boolean;
    stockQty: number;
    saleUnit: "unit" | "kg" | "100g";
    costCents?: number | null;
  }[];
  orders: { id: string; number: number; status: string; totalCents?: number }[];
};

export const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export const CHANNEL = {
  whatsapp: "WhatsApp",
  manual: "Manual",
  wholesale: "Compra en mayorista",
} as const;

export function daysLabel(d: number[] | null, note?: string | null) {
  if (note) return note;
  if (!d?.length) return "—";
  if (d.length === 7) return "Diario";
  return d.map((x) => DAYS[x]).join(", ");
}

function SupplierForm({ supplier, onClose }: { supplier?: Supplier | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: supplier?.name ?? "",
    category: supplier?.category ?? "",
    contactName: supplier?.contactName ?? "",
    whatsapp: supplier?.whatsapp ?? "",
    email: supplier?.email ?? "",
    cuit: supplier?.cuit ?? "",
    legalName: supplier?.legalName ?? "",
    channel: supplier?.channel ?? "whatsapp",
    minOrder: supplier?.minOrderCents ? String(supplier.minOrderCents / 100) : "",
    terms: supplier?.paymentTermsDays != null ? String(supplier.paymentTermsDays) : "",
  });
  const [orderDays, setOrderDays] = useState<number[]>(supplier?.orderDays ?? []);
  const [deliveryDays, setDeliveryDays] = useState<number[]>(supplier?.deliveryDays ?? []);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name.trim(),
        category: f.category || null,
        contactName: f.contactName || null,
        whatsapp: f.whatsapp.replace(/[\s-]/g, "") || null,
        email: f.email || null,
        cuit: f.cuit || null,
        legalName: f.legalName || null,
        channel: f.channel,
        orderDays,
        deliveryDays,
        minOrderCents: f.minOrder ? Math.round(Number(f.minOrder.replace(/\./g, "")) * 100) : null,
        paymentTermsDays: f.terms ? Number(f.terms) : null,
      };
      return supplier
        ? api(`/api/suppliers/${supplier.id}`, { method: "PATCH", body })
        : api("/api/suppliers", { body });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["suppliers"] });
      await qc.invalidateQueries({ queryKey: ["supplier"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo guardar."),
  });
  const dayPicker = (value: number[], onChange: (v: number[]) => void, label: string) => (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="pui-field__label mb-1.5">{label}</legend>
      <div className="pui-chips">
        {DAYS.map((d, i) => (
          <FilterChip
            key={d}
            active={value.includes(i)}
            onClick={() =>
              onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i].sort())
            }
          >
            {d.slice(0, 3)}
          </FilterChip>
        ))}
      </div>
    </fieldset>
  );
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={supplier ? "Editar proveedor" : "Nuevo proveedor"}
      error={error}
      footer={
        <Button
          disabled={!f.name.trim()}
          busy={save.isPending}
          busyLabel="Guardando…"
          onClick={() => save.mutate()}
        >
          Guardar proveedor
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Nombre"
          value={f.name}
          onChange={set("name")}
          placeholder="Distribuidora Andina"
        />
        <TextField
          label="Rubro"
          value={f.category}
          onChange={set("category")}
          placeholder="Bebidas y almacén"
        />
        <TextField
          label="Contacto"
          value={f.contactName}
          onChange={set("contactName")}
          placeholder="Gustavo"
        />
        <TextField
          label="WhatsApp"
          inputMode="tel"
          value={f.whatsapp}
          onChange={set("whatsapp")}
          placeholder="5492614000001"
          hint="Con código de país y área, sin el 0 ni el 15."
        />
        <TextField label="Email" type="email" value={f.email} onChange={set("email")} />
        <SelectField label="Canal" value={f.channel} onChange={set("channel")}>
          {Object.entries(CHANNEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
        <TextField label="Razón social" value={f.legalName} onChange={set("legalName")} />
        <TextField label="CUIT" value={f.cuit} onChange={set("cuit")} />
        <TextField
          label="Pedido mínimo"
          inputMode="decimal"
          value={f.minOrder}
          onChange={set("minOrder")}
          placeholder="150000"
        />
        <TextField
          label="Plazo de pago (días)"
          inputMode="numeric"
          value={f.terms}
          onChange={set("terms")}
          placeholder="15"
        />
        {dayPicker(orderDays, setOrderDays, "Días de pedido")}
        {dayPicker(deliveryDays, setDeliveryDays, "Días de entrega")}
      </div>
    </Sheet>
  );
}

function SupplierDetailView({ id, onEdit }: { id: string; onEdit: (s: Supplier) => void }) {
  const canEdit = useCan("build_orders");
  const canLink = useCanLinkSuppliers();
  const [link, setLink] = useState<{ link: SupplierLink | null } | null>(null);
  const q = useQuery({
    queryKey: ["supplier", id],
    queryFn: () => api<SupplierDetail>(`/api/suppliers/${id}`),
  });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  const s = q.data;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <Avatar name={s.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="pui-title">{s.name}</h2>
          <div className="text-texto-suave">
            {[s.category, s.contactName, CHANNEL[s.channel]].filter(Boolean).join(" · ")}
          </div>
        </div>
        {canEdit && (
          <Button variant="secondary" size="sm" onClick={() => onEdit(s)}>
            Editar
          </Button>
        )}
      </div>
      {s.balanceCents !== undefined && <Stat label="A pagar" value={formatMoney(s.balanceCents)} />}
      <dl className="pui-dl">
        <div>
          <dt>Pedido</dt>
          <dd>{daysLabel(s.orderDays, s.scheduleNote)}</dd>
        </div>
        <div>
          <dt>Entrega</dt>
          <dd>{daysLabel(s.deliveryDays, s.scheduleNote)}</dd>
        </div>
        {s.minOrderCents != null && (
          <div>
            <dt>Pedido mínimo</dt>
            <dd>{formatMoney(s.minOrderCents)}</dd>
          </div>
        )}
        {s.paymentTermsDays != null && (
          <div>
            <dt>Plazo de pago</dt>
            <dd>{plural(s.paymentTermsDays, "día", "días")}</dd>
          </div>
        )}
        {s.whatsapp && (
          <div>
            <dt>WhatsApp</dt>
            <dd>
              <a
                href={`https://wa.me/${s.whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="pui-link"
              >
                +{s.whatsapp}
              </a>
            </dd>
          </div>
        )}
      </dl>
      {!s.whatsapp && (
        <Notice tone="neutral">Sin WhatsApp: los pedidos salen en PDF o texto para copiar.</Notice>
      )}
      <div className="flex flex-col gap-2">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <h3 className="pui-title pui-title--xs">Productos · {s.products.length}</h3>
          {canLink && (
            <Button variant="secondary" size="sm" onClick={() => setLink({ link: null })}>
              Agregar producto
            </Button>
          )}
        </div>
        {s.products.length === 0 && (
          <p className="text-texto-suave">
            Todavía no tiene productos. Vinculalos para armar los pedidos sugeridos.
          </p>
        )}
        <ul className="pui-list pui-list--divided" aria-label="Productos del proveedor">
          {s.products.map((p) => (
            <li key={p.productId} className="flex min-h-14 items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5 font-medium">
                  {p.name}
                  {p.isPrimary && (
                    <Chip tone="marca" icon={Star}>
                      Principal
                    </Chip>
                  )}
                </span>
                <span className="block text-sm text-texto-suave">
                  {[
                    p.supplierCode,
                    p.packQty != null ? `bulto × ${formatQty(p.packQty)}` : null,
                    `stock ${formatQty(p.stockQty, p.saleUnit === "unit" ? "unit" : "kg")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {p.costCents != null && (
                <span className="tnum font-semibold">{formatMoney(p.costCents)}</span>
              )}
              {canLink && (
                <IconButton
                  label={`Editar ${p.name}`}
                  onClick={() =>
                    setLink({
                      link: {
                        ...p,
                        supplierId: s.id,
                        supplierName: s.name,
                        productName: p.name,
                      },
                    })
                  }
                >
                  <Pencil aria-hidden />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      </div>
      {s.orders.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="pui-title pui-title--xs">Pedidos</h3>
          <List className="-mx-3">
            {s.orders.slice(0, 5).map((o) => (
              <Row
                key={o.id}
                dense
                to={`/compras/pedidos/${o.id}`}
                title={`Pedido ${String(o.number).padStart(4, "0")}`}
                detail={ORDER_STATUS[o.status as keyof typeof ORDER_STATUS]?.label ?? o.status}
                chevron
              />
            ))}
          </List>
        </div>
      )}
      {link && (
        <SupplierLinkSheet
          from="supplier"
          supplierId={s.id}
          link={link.link}
          onClose={() => setLink(null)}
        />
      )}
    </div>
  );
}

/** Proveedores: lista con rubro, días, WhatsApp, saldo y último pedido; ficha en panel. */
export function SuppliersPage() {
  const canSee = useCan("count_receive");
  const canEdit = useCan("build_orders");
  const canPrices = useCan("change_prices");
  const canCosts = useCan("view_costs");
  const canPriceList = canPrices && canCosts;
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ s: Supplier | null } | null>(null);
  // En el celular la ficha va sola, a pantalla completa, con "volver" (antes quedaba abajo de todo).
  const wide = useWide();
  const q = useQuery({ queryKey: ["suppliers"], queryFn: () => api<Supplier[]>("/api/suppliers") });
  const total = (q.data ?? []).reduce((s, x) => s + (x.balanceCents ?? 0), 0);
  if (!canSee) return <NoPermissionFor perm="count_receive" />;
  return (
    <Page>
      <PurchasesHeader
        actions={
          (wide || !open) && (
            <>
              {canPriceList && (
                <Button variant="outline" onClick={() => navigate("/compras/listas")}>
                  Cargar lista de precios
                </Button>
              )}
              {canEdit && (
                <Button
                  icon={<Plus aria-hidden />}
                  aria-label="Nuevo proveedor"
                  onClick={() => setForm({ s: null })}
                >
                  Nuevo
                </Button>
              )}
            </>
          )
        }
      />
      {(wide || !open) && q.data?.some((s) => s.balanceCents !== undefined) && (
        <p className="text-texto-suave">
          {plural(q.data.length, "proveedor", "proveedores")} · les debés{" "}
          <strong className="tnum font-semibold text-texto">{formatMoney(total)}</strong>
        </p>
      )}
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState
          title="Todavía no hay proveedores"
          body="Cargá a quién le comprás para armar pedidos."
          action={
            canEdit ? (
              <Button onClick={() => setForm({ s: null })}>Nuevo proveedor</Button>
            ) : undefined
          }
        />
      ) : (
        <SplitView
          open={Boolean(open)}
          columns="lg:grid-cols-[minmax(0,1fr)_440px]"
          list={
            <List card label="Proveedores">
              {q.data.map((s) => (
                <Row
                  key={s.id}
                  onClick={() => setOpen(s.id)}
                  selected={open === s.id}
                  leading={<Avatar name={s.name} />}
                  title={s.name}
                  detail={[
                    s.category,
                    (s.orderDays?.length || s.scheduleNote) &&
                      `pedido ${daysLabel(s.orderDays, s.scheduleNote).toLowerCase()}`,
                    s.deliveryDays?.length &&
                      `entrega ${daysLabel(s.deliveryDays, s.scheduleNote).toLowerCase()}`,
                    s.whatsapp || s.channel !== "whatsapp" ? CHANNEL[s.channel] : "sin WhatsApp",
                    s.lastOrderAt &&
                      `último pedido ${formatDate(new Date(s.lastOrderAt)).slice(0, 5)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  trailing={
                    s.balanceCents !== undefined && (
                      <span className={s.balanceCents ? "" : "font-normal text-texto-suave"}>
                        {formatMoney(s.balanceCents)}
                      </span>
                    )
                  }
                />
              ))}
            </List>
          }
          detail={
            open && (
              <DetailPanel
                label="Ficha del proveedor"
                backLabel="Proveedores"
                onBack={() => setOpen(null)}
              >
                <SupplierDetailView key={open} id={open} onEdit={(s) => setForm({ s })} />
              </DetailPanel>
            )
          }
        />
      )}
      {form && <SupplierForm supplier={form.s} onClose={() => setForm(null)} />}
    </Page>
  );
}
