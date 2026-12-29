import {
  costChange,
  formatDate,
  formatMoney,
  formatQty,
  orderNumber,
  parseDecimal,
  parseMoney,
  receiptSummary,
  roundQty,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Check,
  Circle,
  CircleCheck,
  Minus,
  PackageCheck,
  Plus,
  ReceiptText,
  ScanBarcode,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useGrant, useMe } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { api } from "../../data/api";
import { findByCode } from "../../data/catalog";
import { localDb } from "../../data/db";
import { queuePhoto } from "../../data/files";
import { useLive } from "../../data/live";
import { confirmReceiptLocal } from "../../data/receive";
import { useSettings } from "../../data/settings";
import { beep } from "../../scan/beep";
import { scanRouter } from "../../scan/GlobalScan";
import { getSyncStatus, useSyncStatus } from "../../sync/status";
import { IconBubble } from "../../ui/Avatar";
import { Button, IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip, FilterChip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { Progress } from "../../ui/Progress";
import { SearchField } from "../../ui/SearchField";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { PurchasesHeader } from "./PurchasesTabs";
import {
  NewFromScan,
  ScanFromPhoto,
  type ScanLine,
  type ScanResult,
  useScanAvailable,
} from "./ScanFromPhoto";

type Expected = {
  id: string;
  number: number;
  status: string;
  expectedOn: string | null;
  supplierId: string;
  supplierName: string;
};
type OrderData = {
  id: string;
  number: number;
  expectedOn: string | null;
  supplier: { id: string; name: string };
  lines: {
    orderLineId: string;
    productId: string;
    name: string;
    unit: "unit" | "kg";
    ordered: number;
    alreadyReceived: number;
    tracksExpiry: boolean;
    barcodes: string[];
    priceCents: number;
    costCents?: number | null;
    marginBp?: number;
  }[];
};

type Line = {
  key: string;
  productId: string;
  orderLineId: string | null;
  name: string;
  unit: "unit" | "kg";
  /** Lo que falta recibir del pedido (null si llegó sin pedir). */
  ordered: number | null;
  tracksExpiry: boolean;
  priceCents: number;
  previousCostCents: number | null;
  marginBp: number | null;
  received: string;
  damaged: string;
  lotCode: string;
  expiresOn: string;
  cost: string;
  newPriceCents: number | null;
  /** "Después": queda con el chip "Revisar precio". */
  later: boolean;
};

const num = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;
const qtyText = (n: number, unit: "unit" | "kg") => formatQty(n, unit);
const centsText = (c: number | null) => (c == null ? "" : String(c / 100).replace(".", ","));

/** Pantalla de entrada: recepciones esperadas, sin pedido o en mayorista. */
function Start() {
  const navigate = useNavigate();
  const costs = useGrant("view_costs") === "allow";
  const { version } = useSyncStatus();
  const expected = useQuery({
    queryKey: ["receipts-expected", version],
    placeholderData: (prev) => prev,
    queryFn: () => api<Expected[]>("/api/receipts/expected"),
  });
  const pending = useQuery({
    queryKey: ["receipts-costs"],
    queryFn: () =>
      api<
        {
          id: string;
          supplierName: string | null;
          orderNumber: number | null;
          by: string | null;
          receivedAt: string;
        }[]
      >("/api/receipts?costsPending=1"),
    enabled: costs,
  });
  const suppliers = useLive(
    async () =>
      (await localDb().suppliers.toArray()).filter((s) => !s.deletedAt) as {
        id: string;
        name: string;
        channel?: string;
      }[],
    [],
    [],
  );
  const [supplier, setSupplier] = useState("");
  return (
    <div className="flex flex-col gap-5">
      <Card flush title="Recepciones esperadas">
        {expected.isPending ? (
          <SkeletonList rows={2} className="p-2" />
        ) : expected.isError ? (
          <p className="px-5 pb-5 text-texto-suave">
            Los pedidos se ven con conexión. Igual podés recibir sin pedido.
          </p>
        ) : !expected.data.length ? (
          <EmptyState
            small
            icon={<Truck />}
            title="No hay pedidos en camino"
            body="Cuando se mande un pedido, aparece acá para recibirlo."
          />
        ) : (
          <List className="p-2 pt-0">
            {expected.data.map((o) => (
              <Row
                key={o.id}
                onClick={() => navigate(`/compras/recepcion?pedido=${o.id}`)}
                leading={<IconBubble icon={PackageCheck} />}
                title={`Pedido ${orderNumber(o.number)} · ${o.supplierName}`}
                detail={
                  <>
                    <span className="block">
                      {o.status === "partial"
                        ? "Recibido parcial: falta parte del pedido"
                        : o.expectedOn
                          ? `Entrega ${formatDate(o.expectedOn).slice(0, 5)}`
                          : "Sin fecha"}
                    </span>
                    <span className="font-semibold text-marca">
                      {o.status === "partial" ? "Recibir lo que falta" : "Recibir"}
                    </span>
                  </>
                }
                chevron
              />
            ))}
          </List>
        )}
      </Card>
      {costs && !!pending.data?.length && (
        <Card flush title="Para completar costos">
          <List className="p-2 pt-0">
            {pending.data.map((r) => (
              <Row
                key={r.id}
                onClick={() => navigate(`/compras/recepcion/${r.id}/costos`)}
                leading={<IconBubble icon={ReceiptText} tone="alerta" />}
                title={`${r.orderNumber ? `Pedido ${orderNumber(r.orderNumber)}` : "Sin pedido"} · ${r.supplierName ?? "—"}`}
                detail={`Faltan costos · recibió ${r.by ?? "—"} el ${formatDate(new Date(r.receivedAt)).slice(0, 5)}`}
                chevron
              />
            ))}
          </List>
        </Card>
      )}
      <Card
        title="Sin pedido"
        detail="Lo que llegó sin haberlo pedido acá, o lo que compraste vos en el mayorista."
      >
        <SelectField
          label="Proveedor"
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
        >
          <option value="">Elegí</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={!supplier}
            onClick={() => navigate(`/compras/recepcion?proveedor=${supplier}&tipo=no_order`)}
          >
            Recibir sin pedido
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              navigate(
                `/compras/recepcion?tipo=wholesale${supplier ? `&proveedor=${supplier}` : ""}`,
              )
            }
          >
            Compra en mayorista
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Aviso de costo que cambió, con el precio sugerido. */
function CostNotice({
  line,
  rounding,
  onUpdate,
  onLater,
}: {
  line: Line;
  rounding: number;
  onUpdate: (p: number) => void;
  onLater: () => void;
}) {
  const ch = costChange({
    previousCostCents: line.previousCostCents,
    costCents: line.cost ? parseMoney(line.cost) : null,
    priceCents: line.priceCents,
    marginBp: line.marginBp ?? 4000,
    roundingCents: rounding,
  });
  if (!ch) return null;
  const decided = line.newPriceCents != null || line.later;
  return (
    <div
      role="status"
      className={cx(
        "flex flex-col gap-2 rounded-card p-4",
        ch.up ? "bg-alerta-suave" : "bg-neutro",
      )}
    >
      <div className={cx("flex items-start gap-2 font-semibold", ch.up && "text-alerta")}>
        <TriangleAlert size={20} className="mt-0.5 shrink-0" aria-hidden />
        {ch.text}
      </div>
      <div>{ch.priceText}</div>
      {decided ? (
        <div className="font-semibold text-texto-suave">
          {line.newPriceCents != null
            ? `Precio nuevo: ${formatMoney(line.newPriceCents)}`
            : 'Queda con "Revisar precio"'}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="neutral" onClick={() => onUpdate(ch.suggestedPriceCents)}>
            Actualizar precio
          </Button>
          <Button size="sm" variant="ghost" onClick={onLater}>
            Después · "Revisar precio"
          </Button>
        </div>
      )}
    </div>
  );
}

function Receiving({
  order,
  supplierId,
  kind,
}: {
  order: OrderData | null;
  supplierId: string | null;
  kind: "order" | "no_order" | "wholesale";
}) {
  const me = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const settings = useSettings();
  const costs = useGrant("view_costs") === "allow";
  const [lines, setLines] = useState<Line[]>(() =>
    (order?.lines ?? []).map((l) => ({
      key: l.orderLineId,
      productId: l.productId,
      orderLineId: l.orderLineId,
      name: l.name,
      unit: l.unit,
      ordered: Math.max(0, roundQty(l.ordered - l.alreadyReceived)),
      tracksExpiry: l.tracksExpiry,
      priceCents: l.priceCents,
      previousCostCents: l.costCents ?? null,
      marginBp: l.marginBp ?? null,
      received: "",
      damaged: "",
      lotCode: "",
      expiresOn: "",
      cost: costs ? centsText(l.costCents ?? null) : "",
      newPriceCents: null,
      later: false,
    })),
  );
  const [active, setActive] = useState<string | null>(null);
  const [extras, setExtras] = useState<Record<string, { damaged: boolean; lot: boolean }>>({});
  const [photoId, setPhotoId] = useState<string | null>(null);
  // Factura por foto: proveedor y número leídos, y lo que no se relacionó (para dar de alta).
  const scanAvailable = useScanAvailable();
  const [scanned, setScanned] = useState<{
    supplierId: string | null;
    invoiceNumber: string | null;
  } | null>(null);
  const [newItems, setNewItems] = useState<ScanLine[]>([]);
  const [summary, setSummary] = useState(false);
  const [search, setSearch] = useState("");
  const qtyRef = useRef<HTMLInputElement>(null);
  const phone = useViewport().layout === "phone";
  const codes = useMemo(
    () =>
      new Map(
        (order?.lines ?? []).flatMap((l) => l.barcodes.map((c) => [c, l.orderLineId] as const)),
      ),
    [order],
  );

  const set = (key: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  // La línea quedó cargada: en el celular, la cámara vuelve sola para el próximo producto
  // (si la línea se abrió escaneando).
  const scannedRef = useRef(false);
  /** Qué está mal en una línea cargada, en palabras; null si está bien. */
  const lineProblem = (l: Line): string | null => {
    const rec = num(l.received);
    const dmg = num(l.damaged);
    if (l.received !== "" && parseDecimal(l.received) === null)
      return "Recibido: poné una cantidad.";
    if (rec < 0 || dmg < 0) return "Las cantidades no pueden ser negativas.";
    if (rec > 100_000) return "Recibido: no puede pasar de 100.000.";
    if (l.unit === "unit" && (!Number.isInteger(rec) || !Number.isInteger(dmg)))
      return "Se recibe por unidad: poné números enteros.";
    if (dmg > rec) return `Dañados: no pueden ser más que los ${qtyText(rec, l.unit)} recibidos.`;
    if (
      l.expiresOn &&
      l.expiresOn < new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
    )
      return "Vence: esa fecha ya pasó, revisala.";
    if (l.cost.trim() && (parseMoney(l.cost) === null || (parseMoney(l.cost) ?? 0) < 0))
      return "Costo por unidad: poné un monto, por ejemplo 1500.";
    return null;
  };
  const doneLine = () => {
    const l = lines.find((x) => x.key === active);
    const problem = l ? lineProblem(l) : null;
    if (problem) {
      toast({ text: problem, tone: "error" });
      return;
    }
    setActive(null);
    if (scannedRef.current && phone) scanRouter.openCamera();
    scannedRef.current = false;
  };
  const activate = (key: string) => {
    setActive(key);
    setTimeout(() => {
      qtyRef.current?.focus();
      qtyRef.current?.select();
    }, 50);
  };
  const addProduct = async (productId: string) => {
    const existing = lines.find((l) => l.productId === productId);
    if (existing) return activate(existing.key);
    const p = await localDb().products.get(productId);
    if (!p) return;
    const key = `x-${productId}`;
    let margin: number | null = null;
    if (costs)
      margin =
        (
          await api<Record<string, number>>("/api/receipts/margins", {
            body: { ids: [productId] },
          }).catch(() => ({}) as Record<string, number>)
        )[productId] ?? null;
    setLines((ls) => [
      ...ls,
      {
        key,
        productId,
        orderLineId: null,
        name: p.name,
        unit: p.saleUnit === "unit" ? "unit" : "kg",
        ordered: null,
        tracksExpiry: !!p.tracksExpiry,
        priceCents: p.priceCents,
        previousCostCents: p.costCents ?? null,
        marginBp: margin,
        received: "",
        damaged: "",
        lotCode: "",
        expiresOn: "",
        cost: costs ? centsText(p.costCents ?? null) : "",
        newPriceCents: null,
        later: false,
      },
    ]);
    activate(key);
  };

  /** Una línea de la factura leída: cantidad y costo cargados, para revisar antes de confirmar. */
  const addScanned = async (productId: string, qty: number, costCents: number | null) => {
    const p = await localDb().products.get(productId);
    if (!p) return;
    const patch = {
      received: String(qty).replace(".", ","),
      ...(costs && costCents != null ? { cost: centsText(costCents) } : {}),
    };
    setLines((ls) => {
      const existing = ls.find((l) => l.productId === productId);
      if (existing) return ls.map((l) => (l === existing ? { ...l, ...patch } : l));
      return [
        ...ls,
        {
          key: `x-${productId}`,
          productId,
          orderLineId: null,
          name: p.name,
          unit: p.saleUnit === "unit" ? "unit" : "kg",
          ordered: null,
          tracksExpiry: !!p.tracksExpiry,
          priceCents: p.priceCents,
          previousCostCents: p.costCents ?? null,
          marginBp: null,
          damaged: "",
          lotCode: "",
          expiresOn: "",
          newPriceCents: null,
          later: false,
          cost: costs ? centsText(costCents ?? p.costCents ?? null) : "",
          received: patch.received,
        },
      ];
    });
  };
  const onScanned = async (r: ScanResult, fileId: string) => {
    setPhotoId(fileId);
    setScanned({ supplierId: r.supplierId, invoiceNumber: r.invoiceNumber });
    for (const l of r.lines) if (l.productId) await addScanned(l.productId, l.qty, l.unitCostCents);
    setNewItems(r.lines.filter((l) => !l.productId));
    toast({
      text: `Leímos ${r.lines.length} renglones${r.supplierName ? ` de ${r.supplierName}` : ""}. Revisá antes de confirmar.`,
    });
  };

  useEffect(() => {
    return scanRouter.claim(async (code) => {
      const key = codes.get(code);
      if (key) {
        beep("ok");
        // Solo si leyó la cámara se la reabre al terminar la línea (con la pistola, no).
        scannedRef.current = scanRouter.isCameraOpen();
        scanRouter.closeCamera();
        activate(key);
        return;
      }
      const p = await findByCode(code);
      if (!p) {
        beep("error");
        toast({ text: "Ese código no está cargado. Dalo de alta en Productos.", tone: "error" });
        return;
      }
      beep("ok");
      scanRouter.closeCamera();
      await addProduct(p.id);
    });
  });

  const found = useLive(
    async () => {
      const q = search.trim().toLowerCase();
      if (q.length < 2) return [];
      return (
        await localDb()
          .products.filter((p) => p.active !== false && p.name.toLowerCase().includes(q))
          .limit(6)
          .toArray()
      ).map((p) => ({ id: p.id, name: p.name }));
    },
    [search],
    [],
  );

  const touched = lines.filter((l) => l.received !== "");
  const act = lines.find((l) => l.key === active);
  const sum = receiptSummary(
    lines
      .filter((l) => l.ordered !== null || l.received !== "")
      .map((l) => ({
        name: l.name,
        ordered: l.ordered,
        received: num(l.received),
        damaged: num(l.damaged),
        unit: l.unit,
      })),
  );
  const confirm = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sin sesión");
      return confirmReceiptLocal({
        memberId: me.member.id,
        kind,
        orderId: order?.id ?? null,
        supplierId: supplierId ?? order?.supplier.id ?? scanned?.supplierId ?? null,
        photoId,
        invoiceNumber: scanned?.invoiceNumber ?? null,
        lines: touched
          .filter((l) => num(l.received) > 0)
          .map((l) => ({
            productId: l.productId,
            orderLineId: l.orderLineId,
            qty: num(l.received),
            damagedQty: Math.min(num(l.damaged), num(l.received)),
            ...(costs && l.cost ? { unitCostCents: parseMoney(l.cost) } : {}),
            ...(l.newPriceCents != null ? { newPriceCents: l.newPriceCents } : {}),
            lotCode: l.lotCode || null,
            expiresOn: l.expiresOn || null,
          })),
      });
    },
    onSuccess: () => {
      toast({
        text: `${
          getSyncStatus().online
            ? "Recepción confirmada: entró el stock"
            : "Recepción guardada en el dispositivo: entró el stock y se manda al volver internet"
        }${costs ? "" : ". El dueño o el encargado completan los costos"}`,
        ms: getSyncStatus().online ? 2500 : 6000,
      });
      void qc.invalidateQueries({ queryKey: ["receipts-expected"] });
      void qc.invalidateQueries({ queryKey: ["receive-order"] });
      void qc.invalidateQueries({ queryKey: ["order"] });
      navigate("/compras/recepcion");
    },
    onError: (e) =>
      toast({ text: e instanceof Error ? e.message : "No se pudo confirmar.", tone: "error" }),
  });
  const tryConfirm = () => {
    const bad = touched.map((l) => [l, lineProblem(l)] as const).find(([, p]) => p);
    if (bad) {
      toast({ text: `${bad[0].name}: ${bad[1]}`, tone: "error" });
      setActive(bad[0].key);
      return;
    }
    if (sum.hasDifferences) setSummary(true);
    else confirm.mutate();
  };

  const lineCard = (l: Line) => {
    const rec = num(l.received);
    const missing =
      l.ordered != null && l.received !== "" && rec < l.ordered ? roundQty(l.ordered - rec) : 0;
    const ex = extras[l.key] ?? { damaged: num(l.damaged) > 0, lot: !!l.lotCode || !!l.expiresOn };
    const step = (d: number) =>
      set(l.key, { received: String(Math.max(0, roundQty(rec + d))).replace(".", ",") });
    // Cada error en su campo, en el momento (ronda 3: costo −100 proponía precio −$ 100).
    const costCents = l.cost.trim() ? parseMoney(l.cost) : null;
    const costError =
      l.cost.trim() && (costCents === null || costCents < 0)
        ? "Poné un monto, por ejemplo 1500"
        : null;
    const expiresError =
      l.expiresOn && l.expiresOn < new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
        ? "Esa fecha ya pasó, revisala"
        : null;
    const damagedError =
      num(l.damaged) > rec ? `No pueden ser más que los ${qtyText(rec, l.unit)} recibidos` : null;
    return (
      <section
        aria-label={`Recibiendo ${l.name}`}
        className="pui-card flex flex-col gap-4 border-2 border-marca"
      >
        <div>
          <div className="pui-title pui-title--sm">{l.name}</div>
          <div className="text-texto-suave">
            {l.ordered != null ? `Pedido ${qtyText(l.ordered, l.unit)}` : "Llegó sin pedir"}
            {l.lotCode ? ` · lote ${l.lotCode}` : ""}
            {l.expiresOn ? ` · vence ${formatDate(l.expiresOn).slice(0, 5)}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex-1 font-semibold">Recibido</span>
          <IconButton label="Uno menos" size="lg" tone="soft" onClick={() => step(-1)}>
            <Minus aria-hidden />
          </IconButton>
          <input
            ref={qtyRef}
            aria-label={`Recibido ${l.name}`}
            inputMode="decimal"
            value={l.received}
            placeholder=""
            onChange={(e) => set(l.key, { received: e.target.value.replace(/[^\d,]/g, "") })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                doneLine();
              }
            }}
            className="pui-input pui-input--num h-14 w-24 text-center text-2xl font-semibold"
          />
          <IconButton label="Uno más" size="lg" tone="soft" onClick={() => step(1)}>
            <Plus aria-hidden />
          </IconButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {missing > 0 && (
            <Chip tone="alerta" size="md">
              Faltan {qtyText(missing, l.unit)}
            </Chip>
          )}
          <FilterChip
            active={ex.damaged}
            onClick={() => setExtras((x) => ({ ...x, [l.key]: { ...ex, damaged: !ex.damaged } }))}
          >
            Dañado
          </FilterChip>
          {(settings.features.lots || l.tracksExpiry) && (
            <FilterChip
              active={ex.lot || l.tracksExpiry}
              onClick={() => setExtras((x) => ({ ...x, [l.key]: { ...ex, lot: !ex.lot } }))}
            >
              Lote y vencimiento
            </FilterChip>
          )}
        </div>
        {ex.damaged && (
          <TextField
            label="Dañados (no entran al stock)"
            inputMode="decimal"
            value={l.damaged}
            error={damagedError}
            onChange={(e) => set(l.key, { damaged: e.target.value.replace(/[^\d,]/g, "") })}
          />
        )}
        {(ex.lot || l.tracksExpiry) && (
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Lote"
              value={l.lotCode}
              onChange={(e) => set(l.key, { lotCode: e.target.value })}
            />
            <TextField
              label="Vence"
              type="date"
              value={l.expiresOn}
              error={expiresError}
              onChange={(e) => set(l.key, { expiresOn: e.target.value })}
            />
          </div>
        )}
        {costs && (
          <>
            <TextField
              label="Costo por unidad"
              inputMode="decimal"
              value={l.cost}
              error={costError}
              onChange={(e) =>
                set(l.key, { cost: e.target.value, newPriceCents: null, later: false })
              }
            />
            {!costError && (
              <CostNotice
                line={l}
                rounding={settings.pricing.roundingCents}
                onUpdate={(p) => set(l.key, { newPriceCents: p })}
                onLater={() => set(l.key, { later: true })}
              />
            )}
          </>
        )}
        <Button variant="secondary" onClick={doneLine}>
          Listo, siguiente producto
        </Button>
      </section>
    );
  };

  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={
          order
            ? `Recibir pedido ${orderNumber(order.number)}`
            : kind === "wholesale"
              ? "Compra en mayorista"
              : "Recibir sin pedido"
        }
        detail={
          order
            ? `${order.supplier.name}${order.expectedOn ? ` · entrega ${formatDate(order.expectedOn).slice(0, 5)}` : ""}`
            : "Escaneá o buscá cada producto"
        }
        back={{ label: "Volver a Recepción", to: "/compras/recepcion" }}
      />
      {order && (
        <div className="flex items-center gap-3">
          <Progress className="flex-1" value={touched.length} max={lines.length} />
          <output aria-label="Avance" className="text-sm font-semibold tabular-nums">
            {touched.length} de {lines.length}
          </output>
        </div>
      )}
      <div className="flex items-center gap-3.5 rounded-card bg-marca-suave p-4 text-sobre-marca-suave">
        <ScanBarcode size={24} aria-hidden className="shrink-0" />
        <span className="flex-1 font-semibold">Escaneá lo que llega</span>
        <Button variant="outline" size="sm" onClick={() => scanRouter.openCamera()}>
          Cámara
        </Button>
      </div>
      {act && lineCard(act)}
      {!order && (
        <div className="flex flex-col gap-1">
          <SearchField
            label="Buscar producto"
            placeholder="Buscar producto por nombre"
            value={search}
            onChange={setSearch}
          />
          {found.length > 0 && (
            <List className="-mx-3">
              {found.map((p) => (
                <Row
                  key={p.id}
                  dense
                  title={p.name}
                  trailing={<Plus size={18} aria-hidden className="text-marca" />}
                  onClick={() => {
                    setSearch("");
                    void addProduct(p.id);
                  }}
                />
              ))}
            </List>
          )}
        </div>
      )}
      {order && lines.some((l) => l.received === "") && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() =>
            setLines((ls) =>
              ls.map((l) =>
                l.received === "" && l.ordered != null
                  ? { ...l, received: String(l.ordered).replace(".", ",") }
                  : l,
              ),
            )
          }
        >
          {/* Sin nada contado todavía, dice lo que pasa casi siempre: llegó todo. */}
          {lines.every((l) => l.received === "")
            ? "Llegó todo como el pedido"
            : "Todo lo demás como pedido"}
        </Button>
      )}
      {lines.length > 0 && (
        <List card label="Productos de la recepción">
          {lines.map((l) => {
            const n = num(l.received);
            const short = l.ordered != null && n < l.ordered;
            const bad = l.received !== "" && lineProblem(l);
            return (
              <Row
                key={l.key}
                dense
                onClick={() => activate(l.key)}
                selected={active === l.key}
                leading={
                  bad ? (
                    <TriangleAlert size={22} className="text-peligro" aria-label="Para revisar" />
                  ) : l.received !== "" ? (
                    <CircleCheck
                      size={22}
                      className={short ? "text-alerta" : "text-exito"}
                      aria-hidden
                    />
                  ) : (
                    <Circle size={22} className="text-texto-apagado" aria-hidden />
                  )
                }
                title={<span className="font-medium">{l.name}</span>}
                // Con palabras: "12 → …" no se entendía (ronda 3).
                detail={
                  l.ordered != null ? `Pedido ${qtyText(l.ordered, l.unit)}` : "Llegó sin pedir"
                }
                trailing={
                  l.received === "" ? (
                    <span className="font-normal text-texto-suave">falta contar</span>
                  ) : (
                    `Llegó ${qtyText(n, l.unit)}`
                  )
                }
              />
            );
          })}
        </List>
      )}
      <NewFromScan
        items={newItems}
        onCreated={(item, p) => {
          setNewItems((xs) => xs.filter((x) => x !== item));
          void addScanned(p.id, item.qty, item.unitCostCents);
        }}
      />
      {/* Barra fija abajo con "Confirmar recepción" (diseño 05): no hay que bajar hasta el final. */}
      <div className="sticky bottom-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+12px)] z-10 flex flex-wrap items-center gap-2 rounded-card bg-superficie p-3 shadow-flota md:bottom-4">
        {scanAvailable && <ScanFromPhoto onResult={(r, id) => void onScanned(r, id)} />}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-label="Foto del remito"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setPhotoId(await queuePhoto(f));
          }}
        />
        <IconButton
          label={photoId ? "Remito guardado: sacar otra foto" : "Sacar foto del remito"}
          tone="soft"
          size="lg"
          className="sm:hidden"
          onClick={() => fileRef.current?.click()}
        >
          {photoId ? <Check aria-hidden /> : <Camera aria-hidden />}
        </IconButton>
        <Button
          variant="ghost"
          className="hidden sm:inline-flex"
          icon={photoId ? <Check aria-hidden /> : <Camera aria-hidden />}
          onClick={() => fileRef.current?.click()}
        >
          {photoId ? "Remito guardado" : "Foto del remito"}
        </Button>
        {/* Con el botón apagado, se dice por qué. */}
        <span className="hidden flex-1 text-right text-sm text-texto-suave sm:block">
          {touched.some((l) => num(l.received) > 0) ? "" : "Escaneá o contá algo para confirmar"}
        </span>
        <Button
          size="lg"
          className="ml-auto flex-1 sm:flex-none"
          disabled={!touched.some((l) => num(l.received) > 0)}
          busy={confirm.isPending}
          busyLabel="Confirmando…"
          onClick={tryConfirm}
        >
          Confirmar recepción
        </Button>
      </div>
      {summary && (
        <Sheet
          open
          onClose={() => setSummary(false)}
          title="Recepción con diferencias"
          footer={
            <Button onClick={() => confirm.mutate()} busy={confirm.isPending}>
              Confirmar igual
            </Button>
          }
        >
          <ul className="pui-list pui-list--divided" aria-label="Diferencias">
            {sum.lines.map((t) => (
              <li key={t} className="py-3">
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-texto-suave">
            Lo que falta queda pendiente en el pedido. Los dañados no entran al stock.
          </p>
        </Sheet>
      )}
    </div>
  );
}

/** Recepción de mercadería (pensada para el celular). Funciona sin conexión: queda en cola. */
export function ReceivePage() {
  const can = useCan("count_receive");
  const [params] = useSearchParams();
  const orderId = params.get("pedido");
  const kind =
    (params.get("tipo") as "no_order" | "wholesale" | null) ?? (orderId ? "order" : null);
  // Sin la versión de sincronización en la clave: si cambiara, la pantalla se volvería a montar
  // y se perdería lo cargado (ronda 3). Se refresca al confirmar.
  const order = useQuery({
    queryKey: ["receive-order", orderId],
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => api<OrderData>(`/api/receipts/order/${orderId}`),
    enabled: can && !!orderId,
  });
  if (!can) return <NoPermissionFor perm="count_receive" />;
  return (
    <Page width="list">
      {/* Recibiendo un pedido, la pantalla es solo eso: las pestañas vuelven al terminar. */}
      {!kind && <PurchasesHeader />}
      {!kind ? (
        <Start />
      ) : orderId ? (
        order.isPending ? (
          <SkeletonList />
        ) : order.isError ? (
          <ErrorState
            message="El pedido se ve con conexión. Podés recibir sin pedido y queda en cola."
            onRetry={() => order.refetch()}
          />
        ) : (
          <Receiving
            key={orderId}
            order={order.data}
            supplierId={order.data.supplier.id}
            kind="order"
          />
        )
      ) : (
        <Receiving key={kind} order={null} supplierId={params.get("proveedor")} kind={kind} />
      )}
    </Page>
  );
}
