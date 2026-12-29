import {
  addMisc,
  addProduct,
  applyPriceList,
  applyPromotions,
  bumpQty,
  type CartLine,
  cartTotals,
  creditNeedsPin,
  discountFor,
  formatMoney,
  formatQty,
  lineAmount,
  listPrice,
  METHOD_LABEL,
  moneyInput,
  OpValidationError,
  overDiscountCap,
  parseMoney,
  parseScaleLabel,
  plural,
  RETAIL_LIST_NAME,
  removeLine,
  roundQty,
  type SalePriceList,
  todayAR,
  updateLine,
} from "@mostrador/shared";
import {
  Check,
  CloudDownload,
  CloudOff,
  Pause,
  ScanBarcode,
  ShieldAlert,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useLockScreen } from "../../app/lock";
import { useCan, useGrant, useMe } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { requestPin } from "../../auth/pinAuth";
import { drawerOpenLocal, lineRemovedLocal } from "../../cash/local";
import { OtherShiftNotice } from "../../cash/OtherShiftNotice";
import { useRegister } from "../../cash/useRegister";
import { localStock } from "../../data/catalog";
import { localBalance } from "../../data/customers";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import { useLocalPriceLists } from "../../data/priceLists";
import { useLocalPromotions } from "../../data/promotions";
import { useSettings } from "../../data/settings";
import type { LocalProduct } from "../../data/types";
import { beep } from "../../scan/beep";
import { type ScanSource, scanRouter } from "../../scan/GlobalScan";
import { stripScanLeak } from "../../scan/useScanner";
import { completeSale, type Payment } from "../../sell/complete";
import { productIndex } from "../../sell/searchIndex";
import { heldSales, sale, useHeldSales, useSale } from "../../sell/store";
import { printTicket, shareTicket, ticketFromSale } from "../../sell/ticket";
import { syncEngine } from "../../sync";
import { useSyncStatus } from "../../sync/status";
import { Avatar, IconBubble } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { GroupLabel } from "../../ui/Card";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { List, Row } from "../../ui/List";
import { Menu } from "../../ui/Menu";
import { Notice, NoticeAction } from "../../ui/Notice";
import { NumPad } from "../../ui/NumPad";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, OfflineBanner, Skeleton } from "../../ui/States";
import { toast } from "../../ui/toast";
import { MovementSheet } from "../cash/MovementSheet";
import { OpenShift } from "../cash/OpenShift";
import { CustomerPicker } from "./CustomerPicker";
import { PaymentDialog, type TicketOutput } from "./PaymentDialog";
import { QuickButtons } from "./QuickButtons";
import { SaleDone } from "./SaleDone";
import { type LineWarning, SaleList, SaleTable } from "./SaleLines";
import { SearchBox } from "./SearchBox";
import {
  PriceAtCheckoutDialog,
  PriceCheckDialog,
  RemoveReasonDialog,
  TutorialBanner,
  VariantPickerDialog,
} from "./SellExtras";
import {
  HeldSalesSheet,
  MiscDialog,
  SHORTCUTS_BAR,
  ShortcutsHelp,
  UnknownCodeDialog,
} from "./SmallDialogs";
import { WeightDialog } from "./WeightDialog";

type Dialog =
  | { kind: "pay"; tab?: "account" }
  | { kind: "misc" }
  | { kind: "unknown"; code: string }
  | { kind: "held" }
  | { kind: "help" }
  | { kind: "weight"; product: LocalProduct }
  | { kind: "discount" }
  | { kind: "qty"; lineId: string }
  | { kind: "cash" }
  | { kind: "customer"; back?: "pay" }
  | { kind: "price-check" }
  | { kind: "list" }
  | { kind: "variant"; product: LocalProduct; variants: { product: LocalProduct; stock: number }[] }
  | { kind: "remove"; lineId: string }
  | { kind: "price"; product: LocalProduct; qty?: number }
  | null;

type Done = {
  number: number;
  totalCents: number;
  changeCents: number;
  method: string;
  ticket?: string | null;
};

/** Descuento general (F4): porcentaje o monto; por encima del tope, el cajero necesita PIN. */
/** Cantidad de una línea, tocando el número en el celular. */
/**
 * Tocar una línea: cantidad (con el teclado), descuento a ese producto, precio (con permiso) y
 * nota (§ Vender, "Tocar una línea abre cantidad, descuento por ítem, precio y nota").
 */
/** Dos Enter seguidos cobran; uno solo abre la línea elegida cuando pasa este tiempo. */
const DOUBLE_ENTER_MS = 450;

/** Hora de la última tecla de un carácter: un Enter pegado a ella es el final de un escaneo. */
let lastCharAt = 0;

function QtyDialog({
  line,
  canPrice,
  onApply,
  onClose,
}: {
  line: CartLine | null;
  canPrice: boolean;
  onApply: (
    n: number,
    extra: { discountCents: number; unitPriceCents: number; note: string | null },
  ) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [discount, setDiscount] = useState(
    line?.discountCents ? moneyInput(line.discountCents) : "",
  );
  const [price, setPrice] = useState(line ? moneyInput(line.unitPriceCents) : "");
  const [note, setNote] = useState(line?.note ?? "");
  if (!line) return null;
  const n = typed ? Number(typed) : null;
  const qty = n ?? line.qty;
  const priceCents = canPrice ? parseMoney(price) : line.unitPriceCents;
  const discountCents = discount.trim() ? parseMoney(discount) : 0;
  const lineSub = Math.round((priceCents ?? 0) * qty);
  const error =
    priceCents === null || priceCents <= 0
      ? "Precio: poné un monto, por ejemplo 4600"
      : discountCents === null || discountCents < 0
        ? "Descuento: poné un monto, por ejemplo 500"
        : discountCents > lineSub
          ? `El descuento no puede pasar de ${formatMoney(lineSub)}`
          : note.length > 200
            ? "La nota es muy larga (hasta 200 letras)"
            : null;
  const apply = () =>
    !error &&
    onApply(qty, {
      discountCents: discountCents ?? 0,
      unitPriceCents: priceCents ?? line.unitPriceCents,
      note: note.trim() || null,
    });
  return (
    <Sheet
      open
      onClose={onClose}
      title={line.description}
      focusBox={line.unit === "unit"}
      error={error}
      footer={
        <Button size="lg" disabled={Boolean(error)} onClick={apply} className="flex-1">
          {n === 0 ? "Quitar de la venta" : "Listo"}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {line.unit === "unit" && (
          <div className="flex flex-col gap-3" data-keypad>
            <output
              aria-label="Cantidad"
              className="tnum text-center text-5xl leading-none font-semibold tracking-tight"
            >
              {typed || formatQty(line.qty, line.unit)}
            </output>
            <NumPad
              onKey={(k) => setTyped((t) => (k === "back" ? t.slice(0, -1) : (t + k).slice(0, 3)))}
            />
          </div>
        )}
        <div className="grid grid-cols-2 items-end gap-4">
          <TextField
            label="Descuento a este producto ($)"
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            placeholder="0"
          />
          {canPrice && (
            <TextField
              label={line.unit === "kg" ? "Precio por kg" : "Precio"}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          )}
        </div>
        <TextField
          label="Nota"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ej.: sin cortar"
        />
      </div>
    </Sheet>
  );
}

function DiscountDialog({
  currentCents,
  subtotalCents,
  capBp,
  onApply,
  onClose,
}: {
  currentCents: number;
  subtotalCents: number;
  capBp: number;
  onApply: (cents: number) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(currentCents ? moneyInput(currentCents) : "");
  const pct = value.trim().endsWith("%");
  const n = pct ? Number(value.replace("%", "").replace(",", ".").trim()) : null;
  const cents = pct
    ? Number.isFinite(n)
      ? discountFor(subtotalCents, { percentBp: Math.round((n ?? 0) * 100) })
      : 0
    : (parseMoney(value) ?? 0);
  // Un descuento va de $ 0 al subtotal: ni negativo (sería un recargo) ni más que la venta.
  const error = !value.trim()
    ? null
    : cents <= 0
      ? "Poné un descuento mayor que $ 0 (por ejemplo, 10% o 500)."
      : cents > subtotalCents
        ? `El descuento no puede superar el subtotal (${formatMoney(subtotalCents)}).`
        : null;
  const valid = Boolean(value.trim()) && !error;
  return (
    <Sheet open onClose={onClose} title="Descuento">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onApply(cents);
        }}
      >
        <TextField
          label="Descuento"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="10% o 500"
          hint={`${formatMoney(Math.max(0, cents))} · tope ${capBp / 100} %`}
          error={error}
        />
        <Button type="submit" size="lg" disabled={!valid}>
          Aplicar <Key>Enter</Key>
        </Button>
      </form>
    </Sheet>
  );
}

export function SellPage() {
  const canSell = useCan("sell");
  const discountGrant = useGrant("discount_over_cap");
  const priceGrant = useGrant("change_prices");
  const drawerGrant = useGrant("open_drawer");
  const me = useMe();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { layout } = useViewport();
  const desktop = layout === "desktop" || layout === "wide";
  const settings = useSettings();
  const reg = useRegister();
  const { version, online, pendingSales } = useSyncStatus();
  const { cart, selected, multiplier } = useSale();
  const held = useHeldSales();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalProduct[]>([]);
  const [active, setActive] = useState(0);
  const [quick, setQuick] = useState<LocalProduct[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [warnings, setWarnings] = useState<LineWarning[]>([]);
  const [adultNotice, setAdultNotice] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [priceCode, setPriceCode] = useState<{ value: string; at: number } | null>(null);
  const lastEmptyEnter = useRef(0);
  const openLine = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(openLine.current), []);
  const search = useRef<HTMLInputElement>(null);
  const totals = cartTotals(cart);
  const creditGrant = useGrant("credit_over_limit");
  // Promociones (si están prendidas): se aplican solas y se ven como línea propia.
  const promos = useLocalPromotions(settings.features.promotions);
  // Listas de precios de venta (si están prendidas): la venta toma la del cliente.
  const lists = useLocalPriceLists(settings.features.priceLists);
  const listsRef = useRef<SalePriceList[]>([]);
  listsRef.current = lists;
  const currentList = lists.find((l) => l.id === cart.priceListId) ?? null;
  const lineKey = cart.lines
    .filter((l) => l.kind !== "promo")
    .map((l) => `${l.id}:${l.qty}:${l.unitPriceCents}`)
    .join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: se recalcula cuando cambian las líneas o las promos
  useEffect(() => {
    const current = sale.get().cart;
    const next = applyPromotions(current, promos, todayAR());
    const sig = (c: typeof current) =>
      c.lines
        .filter((l) => l.kind === "promo")
        .map((l) => `${l.promotionId}:${l.unitPriceCents}`)
        .join("|");
    if (sig(next) !== sig(current)) sale.setCart(next, sale.get().selected);
  }, [lineKey, promos]);
  const customer = useLive(
    async () => {
      if (!cart.customerId) return null;
      const c = await localDb().customers.get(cart.customerId);
      return c ? { ...c, balance: await localBalance(c) } : null;
    },
    [cart.customerId, version],
    null,
  );

  useEffect(() => {
    void productIndex(version).then((idx) => setQuick(idx.quickButtons()));
  }, [version]);

  useEffect(() => {
    let cancelled = false;
    void productIndex(version).then((idx) => {
      if (!cancelled) {
        setResults(query.trim() ? idx.search(query) : []);
        setActive(0);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [query, version]);

  const focusSearch = useCallback(() => search.current?.focus(), []);

  // En la Mac, el buscador arranca con el foco (en el iPhone abriría el teclado).
  const shiftOpen = Boolean(reg.shift);
  useEffect(() => {
    if (desktop && shiftOpen) search.current?.focus();
  }, [desktop, shiftOpen]);

  /** Suma un producto a la venta (con el multiplicador "3 *" si lo hay). */
  const addToSale = useCallback(
    async (p: LocalProduct, qty?: number, priceCents?: number) => {
      // Producto con variantes: primero se elige cuál (cada una tiene su stock).
      if (settings.features.variants && !p.variantOfId) {
        const vs = await localDb()
          .products.filter((x) => x.variantOfId === p.id && x.active !== false)
          .toArray();
        if (vs.length) {
          const variants = await Promise.all(
            vs
              .sort((a, b) => (a.variantName ?? "").localeCompare(b.variantName ?? ""))
              .map(async (v) => ({ product: v, stock: await localStock(v) })),
          );
          setDialog({ kind: "variant", product: p, variants });
          return;
        }
      }
      if (p.saleUnit !== "unit" && qty === undefined) {
        // El teclado de peso se abre con la cámara cerrada: si no, queda tapado por el visor.
        scanRouter.closeCamera();
        setDialog({ kind: "weight", product: p });
        return;
      }
      // "Precio al cobrar": primero se tipea el importe.
      if (p.priceAtCheckout && p.saleUnit === "unit" && priceCents === undefined) {
        setDialog({ kind: "price", product: p, qty });
        return;
      }
      const q = qty ?? sale.get().multiplier ?? 1;
      const list = listsRef.current.find((l) => l.id === sale.get().cart.priceListId);
      const r = addProduct(sale.get().cart, p, q, {
        weighedRoundingCents: settings.pricing.weighedRoundingCents,
        priceCents,
        list: list
          ? { name: list.name, priceCents: listPrice(p, list, settings.pricing.roundingCents) }
          : null,
      });
      sale.setCart(r.cart, r.lineId);
      sale.set({ multiplier: null });
      setQuery("");
      if (scanRouter.isCameraOpen()) {
        // Con la cámara abierta no se ve la lista: se avisa cada lectura.
        const line = r.cart.lines.find((l) => l.id === r.lineId);
        const n = line?.qty ?? q;
        toast({
          text: `Agregado: ${p.name}${n > 1 ? ` × ${formatQty(n, line?.unit ?? "unit")}` : ""}`,
          ms: 1800,
        });
      }
      // Un producto recién creado desde el mostrador (sin stock cargado) no pregunta por stock.
      if (p.kind !== "service" && !p.needsReview) {
        const stock = await localStock(p);
        if (stock - q < 0) {
          if (scanRouter.isCameraOpen())
            toast({
              text: `${p.name}: sin stock según el sistema, se vende igual`,
              tone: "error",
              ms: 3000,
            });
          // El signo menos de verdad, como en el resto de la app.
          const qty = (n: number) =>
            formatQty(n, p.saleUnit === "unit" ? "unit" : "kg").replace("-", "−");
          setWarnings((w) => [
            ...w.filter((x) => x.lineId !== r.lineId),
            {
              lineId: r.lineId,
              text: `Sin stock suficiente según el sistema: hay ${qty(stock)} y llevás ${qty(q)}. ¿Vender igual? Queda en ${qty(Math.round((stock - q) * 1000) / 1000)} y se avisa.`,
            },
          ]);
        }
      }
      if (p.ageRestricted) {
        setAdultNotice(`${p.name} es para mayores de 18. Pedí documento si hace falta.`);
        if (scanRouter.isCameraOpen())
          toast({
            text: `${p.name} es para mayores de 18: pedí documento`,
            tone: "info",
            ms: 3000,
          });
      }
      // Con la cámara abierta el buscador queda tapado: enfocarlo solo desplaza la página.
      if (!scanRouter.isCameraOpen()) focusSearch();
    },
    [
      focusSearch,
      settings.pricing.weighedRoundingCents,
      settings.pricing.roundingCents,
      settings.features.variants,
    ],
  );

  /** La venta pasa a otra lista: con el ajuste prendido, las líneas cargadas se recalculan. */
  const switchList = useCallback(
    async (listId: string | null) => {
      const current = sale.get().cart;
      if ((current.priceListId ?? null) === listId) return;
      const list = listsRef.current.find((l) => l.id === listId) ?? null;
      const ids = current.lines.map((l) => l.productId).filter((x): x is string => !!x);
      const prods = new Map(
        (await localDb().products.bulkGet(ids))
          .filter((x): x is LocalProduct => !!x)
          .map((x) => [x.id, x]),
      );
      sale.setCart(
        applyPriceList(
          sale.get().cart,
          list,
          (id) => prods.get(id),
          settings.pricing.roundingCents,
          settings.pricing.recalcOnListChange,
        ),
        sale.get().selected,
      );
    },
    [settings.pricing.roundingCents, settings.pricing.recalcOnListChange],
  );

  /** Quitar un ítem: con el interruptor prendido, se elige el motivo. */
  const removeItem = useCallback(
    (lineId: string) => {
      if (settings.features.removeReason) {
        setDialog({ kind: "remove", lineId });
        return;
      }
      sale.setCart(removeLine(sale.get().cart, lineId), null);
      setWarnings((w) => w.filter((x) => x.lineId !== lineId));
    },
    [settings.features.removeReason],
  );
  // Dentro del visor se ve lo que va: "3 ítems · $ 18.550".
  useEffect(() => {
    scanRouter.setStatus(
      totals.itemCount
        ? `${plural(totals.itemCount, "ítem", "ítems")} · ${formatMoney(totals.totalCents)}`
        : "Todavía no hay nada en la venta",
    );
    return () => scanRouter.setStatus(null);
  }, [totals.itemCount, totals.totalCents]);

  const dialogRef = useRef<Dialog>(null);
  dialogRef.current = dialog;
  const onCode = useCallback(
    async (code: string, from?: ScanSource) => {
      // Consultar precio toma el escaneo sin tocar la venta.
      if (dialogRef.current?.kind === "price-check") {
        beep("ok");
        setPriceCode({ value: code, at: Date.now() });
        return;
      }
      // Con el cobro u otra ventana abierta, un escaneo no hace nada.
      if (dialogRef.current) {
        beep("error");
        return;
      }
      // Un escaneo con el cartel de "Venta lista" arranca la próxima venta.
      setDone(null);
      // Solo la pistola deja escapar su primer dígito al buscador ("coca 7" con la cámara queda).
      if (from !== "camera") setQuery((q) => stripScanLeak(q, code));
      const idx = await productIndex(version);
      const p = idx.search(code, 1)[0];
      const exact =
        p &&
        (p.internalCode === code ||
          (await localDb().barcodes.where("code").equals(code).first())?.productId === p.id);
      if (p && exact) {
        beep("ok");
        await addToSale(p);
        return;
      }
      // Etiqueta de balanza con peso o importe (prefijo configurado, 21 a 29).
      const labels = settings.scale?.labels;
      const label = labels?.enabled ? parseScaleLabel(code, labels) : null;
      if (label) {
        const byPlu = await localDb().products.where("internalCode").equals(label.plu).first();
        if (byPlu && byPlu.active !== false) {
          beep("ok");
          if (label.kind === "weight") await addToSale(byPlu, label.kg);
          else {
            // Por importe: el peso sale del precio por kilo y se cobra lo que dice la etiqueta.
            const kg = roundQty(label.priceCents / (byPlu.priceCents || 1));
            await addToSale(byPlu, kg, kg > 0 ? Math.round(label.priceCents / kg) : undefined);
          }
          return;
        }
      }
      const { findByCode } = await import("../../data/catalog");
      const found = await findByCode(code);
      if (found) {
        beep("ok");
        await addToSale(found);
        return;
      }
      beep("error");
      // Si el catálogo todavía no bajó nunca (recién habilitado), no es un código nuevo: se
      // dice que se está bajando, en vez de ofrecer cargarlo.
      if (!(await localDb().getMeta<string>("sync.cursor"))) {
        toast({
          text: "Todavía estamos bajando los productos. Probá de nuevo en un momento.",
          tone: "info",
          ms: 5000,
        });
        return;
      }
      // El diálogo de código desconocido necesita la pantalla: la cámara se cierra.
      scanRouter.closeCamera();
      setDialog({ kind: "unknown", code });
    },
    [addToSale, version, settings.scale],
  );

  // La venta toma los escaneos (pistola y cámara).
  useEffect(() => scanRouter.claim((c, from) => void onCode(c, from)), [onCode]);

  // Desde la ficha rápida: "Vender".
  useEffect(() => {
    const id = params.get("agregar");
    if (!id) return;
    void localDb()
      .products.get(id)
      .then((p) => p && addToSale(p));
    setParams({}, { replace: true });
  }, [params, setParams, addToSale]);

  const openPay = useCallback(() => {
    if (!sale.get().cart.lines.length) return;
    setDialog({ kind: "pay" });
  }, []);

  const finish = useCallback(
    async (payments: Payment[], surchargeCents: number, output: TicketOutput = "none") => {
      if (!me || !reg.shift || !reg.registerId) return;
      // Fiado por encima del límite o con deuda vencida: el cajero necesita PIN.
      let authorizedBy: string | null = null;
      const fiado = payments
        .filter((p) => p.method === "account")
        .reduce((a, p) => a + p.amountCents, 0);
      if (
        fiado &&
        customer &&
        creditNeedsPin({
          balanceCents: customer.balance,
          limitCents: customer.creditLimitCents,
          overdueCents: customer.overdueCents ?? 0,
          chargeCents: fiado,
        })
      ) {
        if (creditGrant === "pin") {
          const a = await requestPin(
            "credit_over_limit",
            `Fiado de ${formatMoney(fiado)} a ${customer.name}: ${customer.overdueCents ? "tiene deuda vencida" : "se pasa del límite"}. Pedido por ${me.member.name}.`,
          );
          if (!a) return;
          authorizedBy = a.memberId;
        } else if (creditGrant === "deny") {
          toast({ text: "No podés fiar por encima del límite", tone: "error" });
          return;
        }
      }
      setBusy(true);
      try {
        const s = await completeSale({
          member: { id: me.member.id, name: me.member.name },
          registerId: reg.registerId,
          shiftId: reg.shift.id,
          cart: sale.get().cart,
          payments,
          surchargeCents,
          authorizedBy,
        });
        setDone({
          number: s.number,
          totalCents: s.totalCents,
          changeCents: s.changeCents,
          method: [...new Set(payments.map((p) => METHOD_LABEL[p.method].toLowerCase()))].join(
            " + ",
          ),
          ticket:
            output === "print"
              ? "Ticket impreso"
              : output === "share"
                ? "Ticket para compartir"
                : null,
        });
        if (output !== "none") {
          const t = ticketFromSale(s, me.business, settings.tickets.footer, customer?.name);
          // "Deuda en el ticket": el saldo total del cliente después de la compra fiada.
          const fiadoNow = payments
            .filter((p) => p.method === "account")
            .reduce((a, p) => a + p.amountCents, 0);
          if (settings.tickets.showCustomerBalance && fiadoNow && customer)
            t.customerBalanceCents = customer.balance + fiadoNow;
          if (output === "print")
            void printTicket(t, settings.tickets.width, settings.tickets.copies);
          else void shareTicket(t, settings.tickets.width);
        }
        setDialog(null);
        setWarnings([]);
        setAdultNotice(null);
        sale.reset();
      } catch (e) {
        if (e instanceof OpValidationError) {
          toast({ text: `No se cobró: ${e.message}`, tone: "error", ms: 6000 });
          return;
        }
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [me, reg.shift, reg.registerId, customer, creditGrant, settings.tickets],
  );

  const applyDiscount = useCallback(
    async (cents: number) => {
      const sub = cartTotals(sale.get().cart).subtotalCents;
      const over = overDiscountCap(sub, cents, settings.pricing.discountCapBp);
      if (over && discountGrant === "deny") {
        toast({ text: "Ese descuento pasa el tope: pedile a un encargado", tone: "error" });
        return;
      }
      if (over && discountGrant === "pin") {
        const a = await requestPin(
          "discount_over_cap",
          `Descuento de ${formatMoney(cents)}, sobre el tope del ${settings.pricing.discountCapBp / 100} %. Pedido por ${me?.member.name}.`,
        );
        if (!a) return;
      }
      sale.setCart({ ...sale.get().cart, discountCents: cents });
      setDialog(null);
    },
    [settings.pricing.discountCapBp, discountGrant, me],
  );

  const openDrawer = useCallback(async () => {
    if (!me || !reg.registerId) return;
    if (drawerGrant === "deny") {
      toast({ text: "Pedile a un encargado que abra el cajón", tone: "error" });
      return;
    }
    let a: Awaited<ReturnType<typeof requestPin>> = null;
    if (drawerGrant === "pin") {
      a = await requestPin(
        "open_drawer",
        `Abrir el cajón sin venta · pedido por ${me.member.name}.`,
      );
      if (!a) return;
    }
    await drawerOpenLocal(me.member.id, reg.registerId, reg.shift?.id ?? null, a);
    toast({ text: "Sin impresora conectada: abrí el cajón a mano.", tone: "info" });
  }, [drawerGrant, me, reg.registerId, reg.shift]);

  // Atajos del mostrador. La app captura las teclas F aunque el navegador tenga las suyas.
  const locked = useLockScreen();
  useEffect(() => {
    if (dialog || done || locked) return;
    const h = (e: KeyboardEvent) => {
      if (e.key.length === 1) lastCharAt = e.timeStamp;
      const s = sale.get();
      const idx = s.cart.lines.findIndex((l) => l.id === s.selected);
      const searching = query.trim().length > 0;
      const k = e.key;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (/^F\d{1,2}$/.test(k)) stop();
      // Doble Enter con el buscador vacío cobra (como F12). El Enter con que termina un
      // escaneo no cuenta: la pistola ya lo tomó (defaultPrevented).
      if (k === "Enter" && !searching && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        const now = Date.now();
        if (e.defaultPrevented) lastEmptyEnter.current = 0;
        else if (now - lastEmptyEnter.current < DOUBLE_ENTER_MS) {
          lastEmptyEnter.current = 0;
          clearTimeout(openLine.current);
          stop();
          return openPay();
        } else lastEmptyEnter.current = now;
      } else if (k !== "Enter") {
        lastEmptyEnter.current = 0;
        clearTimeout(openLine.current);
      }
      if (k === "F1") return setDialog({ kind: "help" });
      if (k === "F2") return focusSearch();
      if (k === "F3") return setDialog({ kind: "misc" });
      if (k === "F4") return s.cart.lines.length && setDialog({ kind: "discount" });
      if (k === "F5") return setDialog({ kind: "customer" });
      if (k === "F6") return setDialog({ kind: "held" });
      if (k === "F7") return setDialog({ kind: "price-check" });
      if (k === "F9") return reg.shift && setDialog({ kind: "cash" });
      if (k === "F10") return void openDrawer();
      if (k === "F8") return navigate("/caja");
      if (k === "F12" || (k === "Enter" && (e.ctrlKey || e.metaKey))) {
        stop();
        return openPay();
      }
      if (searching && results.length) {
        if (k === "ArrowDown") {
          stop();
          return setActive((a) => Math.min(results.length - 1, a + 1));
        }
        if (k === "ArrowUp") {
          stop();
          return setActive((a) => Math.max(0, a - 1));
        }
        if (k === "Enter") {
          stop();
          const p = results[active];
          return p && void addToSale(p);
        }
      }
      if (k === "*" && /^\d+$/.test(query.trim())) {
        stop();
        const n = Number(query.trim());
        if (n < 1 || n > 999) {
          toast({ text: "Para multiplicar, de 1 a 999: por ejemplo 3 *", tone: "error" });
          return setQuery("");
        }
        sale.set({ multiplier: n });
        return setQuery("");
      }
      // "-5 *" o "1,5 *" no son un multiplicador: se dice, no se ignora (ronda 3).
      if (k === "*" && /^-?[\d.,]+$/.test(query.trim())) {
        stop();
        toast({
          text: "Para multiplicar, un número entero de 1 a 999: por ejemplo 3 *",
          tone: "error",
        });
        return setQuery("");
      }
      // "* 3" con una línea elegida: la deja en 3 unidades (el orden inverso de "3 *").
      if (k === "Enter" && s.selected && /^\*\s*\d+$/.test(query.trim())) {
        stop();
        const n = Number(query.trim().slice(1));
        const line = s.cart.lines.find((l) => l.id === s.selected);
        if (line && n > 0 && n <= 999) {
          let c = s.cart;
          for (let i = 0; i < Math.abs(n - line.qty); i++)
            c = bumpQty(c, s.selected, n > line.qty ? 1 : -1);
          sale.setCart(c, s.selected);
        } else if (line)
          toast({ text: "La cantidad va de 1 a 999: por ejemplo * 3 y Enter", tone: "error" });
        return setQuery("");
      }
      if (k === "Enter" && /^\*/.test(query.trim())) {
        stop();
        toast({
          text: "Para cambiar la cantidad: elegí la línea y tipeá * 3 y Enter",
          tone: "error",
        });
        return setQuery("");
      }
      if (k === "Escape") {
        if (searching) {
          stop();
          return setQuery("");
        }
        if (s.multiplier) return sale.set({ multiplier: null });
      }
      if (searching) return;
      if (k === "Enter" && s.selected && warnings.some((w) => w.lineId === s.selected)) {
        stop();
        return setWarnings((w) => w.filter((x) => x.lineId !== s.selected));
      }
      // Enter con el buscador vacío abre la línea elegida (cantidad, descuento, precio y nota).
      // (No el Enter con que termina un escaneo: ese llega pegado a los dígitos.)
      if (k === "Enter" && s.selected && !query.trim() && e.timeStamp - lastCharAt > 150) {
        stop();
        const sel = s.selected;
        // Se espera un instante: el segundo Enter seguido no abre la línea, cobra.
        clearTimeout(openLine.current);
        openLine.current = window.setTimeout(() => {
          if (!dialogRef.current && sale.get().selected === sel)
            setDialog({ kind: "qty", lineId: sel });
        }, DOUBLE_ENTER_MS);
        return;
      }
      if (k === "ArrowDown" || k === "ArrowUp") {
        stop();
        const next =
          s.cart.lines[
            Math.max(0, Math.min(s.cart.lines.length - 1, idx + (k === "ArrowDown" ? 1 : -1)))
          ];
        return next && sale.set({ selected: next.id });
      }
      if ((k === "+" || k === "-") && s.selected) {
        stop();
        const sel = s.cart.lines.find((l) => l.id === s.selected);
        // "−" con una unidad no borra: se quita con Supr (ronda 3).
        if (k === "-" && sel && sel.qty <= 1) {
          toast({ text: "Para sacarlo de la venta, Supr.", ms: 2000 });
          return;
        }
        return sale.setCart(bumpQty(s.cart, s.selected, k === "+" ? 1 : -1));
      }
      if (k === "Delete" && s.selected) {
        stop();
        return removeItem(s.selected);
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [
    dialog,
    done,
    query,
    results,
    active,
    warnings,
    addToSale,
    focusSearch,
    openPay,
    openDrawer,
    navigate,
    locked,
    removeItem,
    reg.shift,
  ]);

  const promoTotal = -cart.lines
    .filter((l) => l.kind === "promo")
    .reduce((a, l) => a + l.unitPriceCents * l.qty, 0);
  const heldList = useMemo(
    () => held.map((h) => ({ ...h, totalCents: cartTotals(h.cart).totalCents })),
    [held],
  );

  if (!canSell) return <NoPermissionFor perm="sell" />;

  const dialogs = (
    <>
      {dialog?.kind === "pay" && (
        <PaymentDialog
          saleLabel="Venta en curso"
          itemCount={totals.itemCount}
          totalCents={totals.totalCents}
          fiado={
            customer
              ? {
                  customerName: customer.name,
                  balanceCents: customer.balance,
                  limitCents: customer.creditLimitCents,
                  overdue: Boolean(customer.overdueCents),
                }
              : null
          }
          busy={busy}
          initialTab={dialog.tab}
          onPickCustomer={() => setDialog({ kind: "customer", back: "pay" })}
          onConfirm={(p, s, o) => void finish(p, s, o)}
          onClose={() => {
            setDialog(null);
            focusSearch();
          }}
        />
      )}
      {dialog?.kind === "misc" && (
        <MiscDialog
          onClose={() => setDialog(null)}
          onAdd={(cents, desc) => {
            sale.setCart(addMisc(sale.get().cart, { amountCents: cents, description: desc }));
            setDialog(null);
            focusSearch();
          }}
        />
      )}
      {dialog?.kind === "unknown" && (
        <UnknownCodeDialog
          code={dialog.code}
          onClose={() => setDialog(null)}
          onMisc={() => setDialog({ kind: "misc" })}
          onCreated={(p) => {
            setDialog(null);
            void addToSale(p, 1);
          }}
        />
      )}
      {dialog?.kind === "held" && (
        <HeldSalesSheet
          list={heldList}
          canHold={cart.lines.length > 0}
          onClose={() => setDialog(null)}
          onHoldCurrent={() => {
            heldSales.hold(
              cart,
              `${plural(totals.itemCount, "ítem", "ítems")} · ${cart.lines[0]?.description ?? ""}`,
            );
            sale.reset();
            setDialog(null);
            toast({ text: "Venta en espera" });
          }}
          onTake={(id) => {
            const c = heldSales.take(id);
            if (cart.lines.length)
              heldSales.hold(
                cart,
                `${plural(totals.itemCount, "ítem", "ítems")} · ${cart.lines[0]?.description ?? ""}`,
              );
            if (c) sale.setCart(c);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "help" && <ShortcutsHelp onClose={() => setDialog(null)} />}
      {dialog?.kind === "customer" && (
        <CustomerPicker
          current={cart.customerId}
          onClose={() => setDialog(dialog.back ? { kind: "pay", tab: "account" } : null)}
          onClear={() => {
            sale.setCart({ ...sale.get().cart, customerId: null });
            if (lists.length) void switchList(null);
            setDialog(dialog.back ? { kind: "pay", tab: "account" } : null);
          }}
          onPick={(c) => {
            sale.setCart({ ...sale.get().cart, customerId: c.id });
            // Al asignar el cliente, la venta pasa a su lista.
            if (lists.length)
              void switchList(
                lists.some((l) => l.id === c.priceListId) ? (c.priceListId ?? null) : null,
              );
            // Desde el cobro (F5 adentro de Fiado) se vuelve al cobro con el cliente puesto.
            setDialog(dialog.back ? { kind: "pay", tab: "account" } : null);
            if (c.overdueCents) toast({ text: `${c.name} tiene deuda vencida`, tone: "error" });
            if (!dialog.back) focusSearch();
          }}
        />
      )}
      {dialog?.kind === "variant" && (
        <VariantPickerDialog
          product={dialog.product}
          variants={dialog.variants}
          onClose={() => setDialog(null)}
          onPick={(v) => {
            setDialog(null);
            void addToSale(v);
          }}
        />
      )}
      {dialog?.kind === "list" && (
        <Sheet open onClose={() => setDialog(null)} title="Lista de precios">
          <div className="flex flex-col gap-4">
            <p className="pui-text text-texto-suave">
              {settings.pricing.recalcOnListChange
                ? "Lo ya cargado toma el precio de la lista nueva."
                : "Lo ya cargado queda con su precio; lo que agregues va con la lista nueva."}
            </p>
            <List card label="Listas de precios">
              {[{ id: null, name: RETAIL_LIST_NAME }, ...lists].map((l) => {
                const on = (cart.priceListId ?? null) === l.id;
                return (
                  <Row
                    key={l.id ?? "retail"}
                    title={l.name}
                    selected={on}
                    trailing={on ? <Check size={20} aria-label="Elegida" /> : undefined}
                    onClick={() => {
                      void switchList(l.id);
                      setDialog(null);
                      focusSearch();
                    }}
                  />
                );
              })}
            </List>
          </div>
        </Sheet>
      )}
      {dialog?.kind === "price-check" && (
        <PriceCheckDialog
          code={priceCode}
          version={version}
          onClose={() => {
            setDialog(null);
            setPriceCode(null);
            focusSearch();
          }}
        />
      )}
      {dialog?.kind === "price" && (
        <PriceAtCheckoutDialog
          product={dialog.product}
          onClose={() => setDialog(null)}
          onAdd={(cents) => {
            setDialog(null);
            void addToSale(dialog.product, dialog.qty, cents);
          }}
        />
      )}
      {dialog?.kind === "remove" &&
        (() => {
          const line = cart.lines.find((l) => l.id === dialog.lineId);
          if (!line) return null;
          return (
            <RemoveReasonDialog
              description={line.description}
              onClose={() => {
                setDialog(null);
                focusSearch();
              }}
              onPick={(reason) => {
                if (me && reg.registerId)
                  void lineRemovedLocal(me.member.id, reg.registerId, reg.shift?.id ?? null, {
                    productId: line.productId,
                    description: line.description,
                    qty: line.qty,
                    totalCents: lineAmount(line),
                    reason,
                  });
                sale.setCart(removeLine(sale.get().cart, line.id), null);
                setWarnings((w) => w.filter((x) => x.lineId !== line.id));
                setDialog(null);
                focusSearch();
              }}
            />
          );
        })()}
      {dialog?.kind === "weight" && (
        <WeightDialog
          product={dialog.product}
          scale={settings.scale?.serial ? settings.scale : null}
          onClose={() => setDialog(null)}
          onAdd={(kg) => {
            setDialog(null);
            void addToSale(dialog.product, kg);
          }}
        />
      )}
      {dialog?.kind === "qty" && (
        <QtyDialog
          line={cart.lines.find((l) => l.id === dialog.lineId) ?? null}
          canPrice={priceGrant === "allow"}
          onApply={async (n, extra) => {
            const line = sale.get().cart.lines.find((l) => l.id === dialog.lineId);
            if (line && n > 0 && n <= 999) {
              // El descuento por producto sobre el tope pide PIN, como el de toda la venta.
              const sub = cartTotals(sale.get().cart).subtotalCents;
              if (
                extra.discountCents > line.discountCents &&
                overDiscountCap(sub, extra.discountCents, settings.pricing.discountCapBp) &&
                discountGrant === "pin"
              ) {
                const a = await requestPin(
                  "discount_over_cap",
                  `Descuento de ${formatMoney(extra.discountCents)} en ${line.description}, sobre el tope. Pedido por ${me?.member.name}.`,
                );
                if (!a) return;
              }
              let c = sale.get().cart;
              if (line.unit === "unit")
                for (let i = 0; i < Math.abs(n - line.qty); i++)
                  c = bumpQty(c, line.id, n > line.qty ? 1 : -1);
              c = updateLine(c, line.id, extra);
              sale.setCart(c, line.id);
            }
            if (line && n === 0) sale.setCart(removeLine(sale.get().cart, line.id), null);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "discount" && (
        <DiscountDialog
          currentCents={totals.discountCents}
          subtotalCents={totals.subtotalCents}
          capBp={settings.pricing.discountCapBp}
          onApply={(c) => void applyDiscount(c)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "cash" && reg.shift && (
        <MovementSheet
          open
          onClose={() => setDialog(null)}
          shiftId={reg.shift.id}
          shift={reg.shift}
          registerName={reg.registerName}
        />
      )}
      {done && (
        <SaleDone
          {...done}
          onDone={(key) => {
            setDone(null);
            // "2 *" tipeado sobre la pantalla verde: el 2 arranca la venta nueva, no se pierde.
            if (key && /^[0-9a-zá-úñ]$/i.test(key)) setQuery(key);
            focusSearch();
          }}
        />
      )}
    </>
  );

  if (!reg.ready) {
    return (
      <div className="flex flex-col gap-4 p-6" role="status" aria-label="Cargando la caja">
        <Skeleton className="h-13 rounded-full" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  }

  // Caja cerrada: un aviso bloquea la venta y ofrece abrirla.
  if (!reg.shift) {
    return (
      <div className="flex min-h-full items-center justify-center p-4">
        {reg.registerId ? (
          <OpenShift registerId={reg.registerId} registerName={reg.registerName} />
        ) : (
          <EmptyState
            icon={online ? <CloudDownload /> : <CloudOff />}
            title={online ? "Bajando la configuración de las cajas…" : "Sin internet"}
            body={
              online
                ? undefined
                : "Todavía no bajó la configuración de las cajas: conectate una vez para poder vender."
            }
            action={
              <Button variant="secondary" onClick={() => void syncEngine().kick()}>
                Reintentar
              </Button>
            }
          />
        )}
      </div>
    );
  }

  const notices = (
    <>
      <OtherShiftNotice />
      <TutorialBanner version={version} hasLines={cart.lines.length > 0} sold={!!done} />
      {adultNotice && (
        <Notice
          tone="warn"
          icon={ShieldAlert}
          action={<NoticeAction onClick={() => setAdultNotice(null)}>Entendido</NoticeAction>}
        >
          {adultNotice}
        </Notice>
      )}
      {!online && (
        <OfflineBanner>
          Sin internet: podés seguir vendiendo. Las ventas se guardan acá y se sincronizan solas al
          volver{pendingSales ? ` (${pendingSales} por sincronizar)` : ""}.
        </OfflineBanner>
      )}
    </>
  );
  const empty = (
    <EmptyState
      small
      icon={<ScanBarcode />}
      title="Escaneá el primer producto"
      body={
        desktop
          ? "O buscalo por nombre. Lo que no tiene código está acá abajo."
          : "Con la cámara o por nombre. Lo que no tiene código está acá abajo."
      }
    />
  );
  const customerText = customer && (
    <>
      Saldo {formatMoney(customer.balance)} · límite {formatMoney(customer.creditLimitCents)}
      {customer.overdueCents ? (
        <span className="font-semibold text-peligro">
          {" "}
          · vencido {formatMoney(customer.overdueCents)}
        </span>
      ) : null}
    </>
  );
  const savings = [
    { label: "Subtotal", cents: totals.subtotalCents, sign: "" },
    { label: "Promociones", cents: promoTotal, sign: "−" },
    { label: "Descuento", cents: totals.discountCents, sign: "−" },
  ].filter((x) => x.cents > 0);

  if (!desktop) {
    return (
      // En el celular la página mide su contenido: se resta la barra de arriba (56) y la de abajo
      // para que Cobrar quede siempre al alcance del pulgar.
      <div className="mx-auto flex min-h-[calc(100dvh-56px-16px-var(--pui-tab-h)-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-3xl flex-col gap-4 px-4 pt-3 pb-0 sm:px-6 md:min-h-full md:pb-4">
        <SearchBox
          ref={search}
          value={query}
          onChange={setQuery}
          results={results}
          active={active}
          onPick={(p) => void addToSale(p)}
          multiplier={multiplier}
          onCamera={() => scanRouter.openCamera()}
        />
        <div className="flex flex-col gap-2 empty:hidden">{notices}</div>
        {customer && (
          <List card label="Cliente de la venta">
            <Row
              leading={<Avatar name={customer.name} />}
              title={customer.name}
              detail={customerText}
              chevron
              onClick={() => setDialog({ kind: "customer" })}
            />
          </List>
        )}
        {cart.lines.length ? (
          <SaleList
            lines={cart.lines}
            warnings={warnings}
            onQty={(id, dir) => sale.setCart(bumpQty(cart, id, dir))}
            onEditQty={(id) => setDialog({ kind: "qty", lineId: id })}
            onRemove={removeItem}
            onDismissWarning={(id) => setWarnings((w) => w.filter((x) => x.lineId !== id))}
          />
        ) : (
          empty
        )}
        {quick.length > 0 && (
          <div className="flex flex-col gap-2">
            <GroupLabel>Sin código</GroupLabel>
            <QuickButtons row products={quick} onPick={(p) => void addToSale(p)} />
          </div>
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setDialog({ kind: "held" })}
            icon={<Pause aria-hidden />}
          >
            Espera{held.length ? ` · ${held.length}` : ""}
          </Button>
          <Button variant="outline" className="flex-1" onClick={() => setDialog({ kind: "misc" })}>
            Varios
          </Button>
          <Menu
            label="Más"
            up
            className="flex-1 [&>button]:w-full"
            items={[
              { label: "Consultar precio", onSelect: () => setDialog({ kind: "price-check" }) },
              { label: "Asignar cliente o fiado", onSelect: () => setDialog({ kind: "customer" }) },
              {
                label: `Lista de precios: ${currentList?.name ?? RETAIL_LIST_NAME}`,
                hidden: !lists.length,
                onSelect: () => setDialog({ kind: "list" }),
              },
              {
                label: "Descuento",
                hidden: !cart.lines.length,
                onSelect: () => setDialog({ kind: "discount" }),
              },
              { label: "Historial de ventas", onSelect: () => navigate("/vender/historial") },
              { label: "Ventas en espera", onSelect: () => setDialog({ kind: "held" }) },
            ]}
          />
        </div>
        <div className="sticky bottom-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+12px)] z-10 mt-auto flex flex-col gap-2 md:bottom-4">
          {savings.length > 1 && (
            <div className="flex flex-wrap justify-end gap-x-4 rounded-ui bg-superficie px-3 text-sm text-texto-suave">
              {savings.map((x) => (
                <span key={x.label}>
                  {x.label}{" "}
                  <span className="tnum font-semibold text-texto">
                    {x.sign}
                    {formatMoney(x.cents)}
                  </span>
                </span>
              ))}
            </div>
          )}
          <Button
            size="xl"
            onClick={openPay}
            disabled={!cart.lines.length}
            className="w-full justify-between shadow-flota disabled:shadow-none"
          >
            <span className="font-medium">
              {plural(totals.itemCount, "ítem", "ítems")} · {formatMoney(totals.totalCents)}
            </span>
            <span>Cobrar</span>
          </Button>
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_21rem] min-[1440px]:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="flex min-h-0 flex-col">
        <div className="relative z-20 flex items-center gap-3 px-6 pt-5 pb-4">
          <SearchBox
            ref={search}
            value={query}
            onChange={setQuery}
            results={results}
            active={active}
            onPick={(p) => void addToSale(p)}
            multiplier={multiplier}
          />
          <Button variant="outline" size="lg" onClick={() => setDialog({ kind: "misc" })}>
            Varios <Key>F3</Key>
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-4">
          {cart.lines.length ? (
            <SaleTable
              lines={cart.lines}
              selected={selected}
              // Tocar la línea ya elegida la abre (como Enter).
              onSelect={(id) =>
                sale.get().selected === id
                  ? setDialog({ kind: "qty", lineId: id })
                  : sale.set({ selected: id })
              }
              warnings={warnings}
              onDismissWarning={(id) => setWarnings((w) => w.filter((x) => x.lineId !== id))}
              onQty={(id, dir) => sale.setCart(bumpQty(cart, id, dir))}
              onRemove={removeItem}
            />
          ) : (
            empty
          )}
          {notices}
          {quick.length > 0 && (
            <div className="flex flex-col gap-2">
              <GroupLabel>Sin código · pesables y sueltos</GroupLabel>
              <QuickButtons products={quick} onPick={(p) => void addToSale(p)} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-borde px-6 py-3 text-xs text-texto-suave">
          {SHORTCUTS_BAR.map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <kbd className="pui-kbd">{k}</kbd>
              {v}
            </span>
          ))}
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setDialog({ kind: "help" })}
            className="pui-link ml-auto text-xs"
          >
            Atajos (F1)
          </button>
        </div>
      </div>
      <aside
        aria-label="Total"
        className="m-3 ml-0 flex min-h-0 flex-col gap-4 overflow-y-auto rounded-panel bg-fondo-suave p-5 min-[1440px]:p-7"
      >
        <div className="flex justify-between gap-3 text-texto-suave">
          <span>Venta en curso</span>
          <span>{plural(totals.itemCount, "ítem", "ítems")}</span>
        </div>
        <output
          className="tnum block text-5xl leading-none font-semibold tracking-tight min-[1440px]:text-6xl"
          aria-label="Total"
        >
          {formatMoney(totals.totalCents)}
        </output>
        {/* Subtotal, promociones y descuento solo cuando hay algo que restar. */}
        {savings.length > 1 && (
          <dl className="m-0 flex flex-col gap-1.5">
            {savings.map((x) => (
              <div key={x.label} className="flex justify-between gap-3">
                <dt className="text-texto-suave">{x.label}</dt>
                <dd className={cx("tnum m-0", x.sign && "font-semibold text-exito")}>
                  {x.sign}
                  {formatMoney(x.cents)}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <List card label="Cliente y lista" className="bg-superficie">
          <Row
            leading={
              customer ? <Avatar name={customer.name} /> : <IconBubble icon={User} tone="neutro" />
            }
            title={customer ? customer.name : "Asignar cliente o fiado"}
            detail={customerText || undefined}
            trailing={<Key>F5</Key>}
            onClick={() => setDialog({ kind: "customer" })}
          />
          {lists.length > 0 && (
            <Row
              title="Lista de precios"
              trailing={currentList?.name ?? RETAIL_LIST_NAME}
              chevron
              onClick={() => setDialog({ kind: "list" })}
            />
          )}
        </List>
        <div className="flex-1" />
        <Button size="xl" onClick={openPay} disabled={!cart.lines.length} className="shrink-0">
          Cobrar <Key>F12</Key>
        </Button>
        {/* Modo simple: Cobrar domina; espera a mano y lo demás en Más (las teclas F siguen). */}
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setDialog({ kind: "held" })}>
            Espera{held.length ? ` · ${held.length}` : ""} <Key>F6</Key>
          </Button>
          <Menu
            label="Más"
            up
            align="right"
            className="flex-1 [&>button]:w-full"
            items={[
              {
                label: "Descuento · F4",
                hidden: !cart.lines.length,
                onSelect: () => setDialog({ kind: "discount" }),
              },
              {
                label: "Consultar precio · F7",
                onSelect: () => setDialog({ kind: "price-check" }),
              },
              {
                label:
                  drawerGrant === "pin" ? "Abrir el cajón (con PIN) · F10" : "Abrir el cajón · F10",
                onSelect: () => void openDrawer(),
              },
              { label: "Historial de ventas", onSelect: () => navigate("/vender/historial") },
              {
                label: "Salir del modo mostrador",
                onSelect: () => navigate(me?.member.role === "cashier" ? "/caja" : "/inicio"),
              },
            ]}
          />
        </div>
      </aside>
      {dialogs}
    </div>
  );
}
