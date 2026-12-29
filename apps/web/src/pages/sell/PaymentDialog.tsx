import type { Tender } from "@mostrador/shared";
import {
  canComplete,
  checkoutState,
  formatMoney,
  METHOD_LABEL,
  makeTender,
  type PaymentMethodCode,
  plural,
} from "@mostrador/shared";
import { Banknote, CreditCard, HandCoins, QrCode, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGrant, usePinEnabled } from "../../app/session";
import { useSettings } from "../../data/settings";
import { Avatar } from "../../ui/Avatar";
import { Button, IconButton } from "../../ui/Button";
import { GroupLabel } from "../../ui/Card";
import { Checkbox } from "../../ui/Checkbox";
import { cx } from "../../ui/cx";
import { Key } from "../../ui/Key";
import { Notice } from "../../ui/Notice";
import { NumPad } from "../../ui/NumPad";
import { isFrontDialog, Overlay } from "../../ui/Overlay";
import { Segmented } from "../../ui/Segmented";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";

type Tab = "cash" | "card" | "transfer" | "account";

const TABS: { id: Tab; label: string; icon: typeof Banknote; key: string }[] = [
  { id: "cash", label: "Efectivo", icon: Banknote, key: "E" },
  { id: "card", label: "Tarjeta", icon: CreditCard, key: "T" },
  { id: "transfer", label: "Transferencia o QR", icon: QrCode, key: "Q" },
  { id: "account", label: "Fiado", icon: HandCoins, key: "F" },
];

const BILLS = [100_000, 200_000, 1_000_000, 2_000_000];

export type TicketOutput = "print" | "share" | "none";

export type FiadoInfo = {
  customerName: string;
  balanceCents: number;
  limitCents: number;
  overdue: boolean;
};

/**
 * Cobro (F12): total grande, cuatro medios, pago combinado y vuelto en grande.
 * Recargos por medio (crédito +10 %) se muestran como línea antes de confirmar.
 */
export function PaymentDialog({
  saleLabel,
  itemCount,
  totalCents,
  fiado,
  onConfirm,
  onClose,
  busy,
  initialTab,
  onPickCustomer,
}: {
  saleLabel: string;
  itemCount: number;
  totalCents: number;
  /** Cliente asignado (F5): habilita Fiado. */
  fiado: FiadoInfo | null;
  onConfirm: (payments: Tender[], surchargeCents: number, output: TicketOutput) => void;
  onClose: () => void;
  busy?: boolean;
  /** Pestaña con la que abre (al volver de elegir cliente: Fiado). */
  initialTab?: Tab;
  /** F5 adentro del cobro: elegir el cliente sin cerrar la venta. */
  onPickCustomer?: () => void;
}) {
  const settings = useSettings();
  const pinOn = usePinEnabled();
  const methods = settings.payments.methods;
  const creditGrant = useGrant("credit_over_limit");
  const [payments, setPayments] = useState<Tender[]>([]);
  const [tab, setTab] = useState<Tab>(initialTab ?? "cash");
  const [card, setCard] = useState<"debit" | "credit">("debit");
  const [transfer, setTransfer] = useState<"transfer" | "qr">("qr");
  const [verified, setVerified] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [output, setOutput] = useState<TicketOutput>(settings.tickets.printer ? "print" : "none");
  const box = useRef<HTMLDivElement>(null);
  // El foco pasa a la ventana: lo que se tipea va al monto, no al buscador de atrás.
  useEffect(() => {
    box.current?.focus();
  }, []);

  const typedCents = typed !== null ? Number(typed || "0") * 100 : null;
  const state = checkoutState(totalCents, payments);
  const { remainingCents: remaining, changeCents } = state;
  const surcharge = state.surchargeCents;
  const due = state.dueCents;
  const method: PaymentMethodCode =
    tab === "card" ? card : tab === "transfer" ? transfer : tab === "account" ? "account" : "cash";
  const bp = methods[method]?.surchargeBp ?? 0;
  const pending = makeTender({
    method,
    remainingCents: remaining,
    typedCents,
    surchargeBp: bp,
    verified,
  });
  const base = typedCents ?? remaining;
  const extra = pending?.surchargeCents ?? 0;
  /** Lo que todavía falta, contando lo que se está tipeando en el medio elegido. */
  const current = pending ? pending.amountCents - extra : 0;
  // "Falta" es lo que queda después de los pagos ya agregados; con algo tipeado, descuenta eso.
  // Sin pagos y sin tipear no se muestra: el medio elegido cubre justo el total.
  const stillDue = typed !== null ? Math.max(0, remaining - current) : remaining;
  const showDue = payments.length > 0 || (typed !== null && stillDue > 0);
  // Lo que se muestra en grande: en efectivo, lo recibido; con otro medio, lo que se cobra
  // (con el recargo incluido: es el número que va al posnet).
  const shown = tab === "cash" ? current : (pending?.amountCents ?? 0);
  const projectedChange =
    tab === "cash" && pending ? Math.max(0, pending.amountCents - remaining) : changeCents;

  const blocked =
    tab === "transfer" && !verified
      ? 'Para confirmar, tildá "Verificada en el banco"'
      : tab === "account" && !fiado
        ? "Elegí el cliente para fiar"
        : null;
  /** "crédito", "débito", pero "QR o billetera" (la sigla no se baja). */
  const lower = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.toLowerCase());

  const confirm = useCallback(() => {
    if (busy) return;
    let list = payments;
    if (remaining > 0) {
      if (blocked || !pending) return;
      list = [...payments, pending];
      if (!canComplete(totalCents, list)) {
        setPayments(list);
        setTyped(null);
        setVerified(false);
        return;
      }
    }
    onConfirm(list, checkoutState(totalCents, list).surchargeCents, output);
  }, [busy, payments, remaining, blocked, pending, totalCents, onConfirm, output]);

  const pickTab = useCallback(
    (t: Tab) => {
      if (t === "account" && !methods.account.enabled) return;
      setTab(t);
      setTyped(null);
    },
    [methods.account.enabled],
  );

  // Teclado: dígitos al monto; E, T, Q y F eligen el medio; V tilda "Verificada"; F5 elige
  // cliente; Enter agrega el pago o confirma; Ctrl+Enter y F12 confirman; Esc vuelve a la venta.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key;
      // Con el PIN abierto encima, las teclas son del PIN. (Esc lo maneja la ventana.)
      if (!isFrontDialog(box.current)) return;
      if (k === "F5") {
        e.preventDefault();
        onPickCustomer?.();
        return;
      }
      // Ctrl+1 a Ctrl+4: los billetes de efectivo rápido ($ 1.000, $ 2.000, $ 10.000, $ 20.000).
      if ((e.ctrlKey || e.metaKey) && /^[1-4]$/.test(k) && tab === "cash") {
        e.preventDefault();
        const b = BILLS[Number(k) - 1] ?? 0;
        setTyped((t) => String((Number(t ?? "0") || 0) + b / 100));
        return;
      }
      const letter = k.length === 1 ? k.toUpperCase() : "";
      const t = TABS.find((x) => x.key === letter);
      if (t && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        pickTab(t.id);
        return;
      }
      // D y C: tarjeta de débito o de crédito, sin tabular hasta el botón (ronda 3).
      if ((letter === "D" || letter === "C") && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        pickTab("card");
        setCard(letter === "D" ? "debit" : "credit");
        box.current?.focus();
        return;
      }
      if (letter === "V" && tab === "transfer") {
        e.preventDefault();
        setVerified((v) => !v);
        return;
      }
      if (k === "Enter" || k === "F12") {
        // Enter sobre un botón o una casilla enfocados los activa (eso es lo que uno espera al
        // llegar con Tab hasta "Tarjeta"): no confirma el cobro.
        const el = document.activeElement;
        if (
          k === "Enter" &&
          !e.ctrlKey &&
          !e.metaKey &&
          el instanceof HTMLElement &&
          el !== box.current &&
          box.current?.contains(el) &&
          (el.tagName === "BUTTON" || el.tagName === "INPUT" || el.tagName === "LABEL")
        ) {
          return;
        }
        e.preventDefault();
        confirm();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [confirm, onPickCustomer, pickTab, tab]);

  const onKey = useCallback((k: string) => {
    setTyped((t) => {
      const cur = t ?? "";
      if (k === "back") return cur.slice(0, -1);
      if (k === ",") return cur;
      return (cur + k).replace(/^0+/, "").slice(0, 9);
    });
  }, []);

  const summary = useMemo(
    () => payments.map((p, i) => ({ ...p, key: `${i}-${p.method}` })),
    [payments],
  );

  const wide = useWide();
  const quickCash = (
    <>
      <button
        type="button"
        aria-pressed={typed === null}
        onClick={() => setTyped(null)}
        className="pui-chip min-h-11 shrink-0 justify-center"
      >
        Justo
      </button>
      {BILLS.map((b) => (
        <button
          key={b}
          type="button"
          onClick={() => setTyped((t) => String((Number(t ?? "0") || 0) + b / 100))}
          className="pui-chip tnum min-h-11 shrink-0 justify-center"
        >
          {formatMoney(b)}
        </button>
      ))}
    </>
  );
  const adding = remaining > 0 && current < remaining;
  return (
    <Overlay
      label="Cobrar"
      size="xl"
      boxRef={box}
      tabIndex={-1}
      onEscape={onClose}
      data-keypad
      className="max-h-[calc(100dvh-0.75rem)]"
    >
      {/* En la compu, el resumen a la izquierda; en el celular, arriba (y el ticket al final). */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <div className="flex flex-col gap-3 bg-fondo-suave px-5 pt-3 pb-4 lg:gap-4 lg:p-7">
          <div className="flex min-h-11 items-center justify-between gap-3 text-texto-suave">
            <span>
              {saleLabel} · {plural(itemCount, "ítem", "ítems")}
            </span>
            <IconButton
              label="Volver a la venta"
              tone="soft"
              onClick={onClose}
              className="-mr-2 lg:hidden"
            >
              <X aria-hidden />
            </IconButton>
          </div>
          <output
            className="tnum block text-5xl leading-none font-semibold tracking-tight"
            aria-label="Total a cobrar"
          >
            {formatMoney(due + (remaining > 0 ? extra : 0))}
          </output>
          {(surcharge > 0 || extra > 0) && (
            <div className="text-texto-suave">
              Incluye recargo {lower(METHOD_LABEL[method])}{" "}
              {formatMoney(surcharge + (remaining > 0 ? extra : 0))}
            </div>
          )}
          {/* Sin pagos cargados, el rótulo solo no dice nada (ronda 3: "PAGOS" vacío). */}
          {summary.length > 0 && (
            <div className="flex flex-col gap-1">
              <GroupLabel>Pagos</GroupLabel>
              <ul className="m-0 list-none p-0">
                {summary.map((p) => (
                  <li key={p.key} className="flex justify-between gap-3 py-1.5">
                    <span>{METHOD_LABEL[p.method]}</span>
                    <span className="tnum font-semibold">{formatMoney(p.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {showDue && (
            <div
              className={cx(
                "flex justify-between rounded-ui px-4 py-3 font-semibold",
                stillDue > 0 ? "bg-alerta-suave text-alerta" : "bg-exito-suave text-exito",
              )}
            >
              <span>Falta</span>
              <span className="tnum">{formatMoney(stillDue)}</span>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-7">
          <div className="hidden items-start justify-between gap-3 lg:flex">
            <div>
              <h2 className="pui-title">Cobrar</h2>
              <p className="pui-text pui-text--sm text-texto-suave">Enter cobra · Esc vuelve</p>
            </div>
            <IconButton label="Volver a la venta" tone="soft" onClick={onClose}>
              <X aria-hidden />
            </IconButton>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                aria-keyshortcuts={t.key}
                disabled={t.id === "account" && !methods.account.enabled}
                title={
                  t.id === "account" && !methods.account.enabled
                    ? "El fiado está apagado en Ajustes › Medios de pago"
                    : undefined
                }
                onClick={() => pickTab(t.id)}
                className={cx(
                  "relative flex min-h-13 items-center justify-center gap-2 rounded-ui border px-2 lg:min-h-18 lg:flex-col lg:gap-1.5 text-sm leading-tight font-semibold transition-colors disabled:border-transparent disabled:bg-deshabilitado disabled:text-texto-apagado",
                  tab === t.id
                    ? "border-marca bg-marca text-sobre-marca"
                    : "border-borde-fuerte bg-superficie enabled:hover:bg-paso",
                )}
              >
                <t.icon size={20} aria-hidden className="shrink-0" />
                {t.label}
                <Key className="absolute top-1.5 right-1.5">{t.key}</Key>
              </button>
            ))}
          </div>

          {tab === "card" && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Segmented
                label="Tipo de tarjeta"
                value={card}
                options={(["debit", "credit"] as const).map((c) => ({
                  id: c,
                  label: `${METHOD_LABEL[c]}${methods[c].surchargeBp ? ` +${methods[c].surchargeBp / 100} %` : ""}`,
                  hint: c === "debit" ? "D" : "C",
                }))}
                onChange={(c) => {
                  setCard(c);
                  // El foco vuelve al cobro: el Enter siguiente cobra.
                  box.current?.focus();
                }}
              />
              <span className="text-sm text-texto-suave">Cobrá en el posnet y confirmá acá.</span>
            </div>
          )}
          {tab === "transfer" && (
            <div className="flex flex-col gap-3">
              <Segmented
                label="QR o transferencia"
                value={transfer}
                options={(["qr", "transfer"] as const).map((c) => ({
                  id: c,
                  label: METHOD_LABEL[c],
                }))}
                onChange={(c) => {
                  setTransfer(c);
                  box.current?.focus();
                }}
              />
              <div className="flex items-center gap-4 rounded-card bg-fondo-suave p-4">
                {settings.payments.qrImage ? (
                  <img
                    src={settings.payments.qrImage}
                    alt="QR del local"
                    className="size-28 rounded-ui bg-white p-1"
                  />
                ) : (
                  <div className="flex size-24 shrink-0 flex-col items-center justify-center gap-1 rounded-ui bg-neutro p-2 text-center text-xs text-texto-suave">
                    <QrCode size={24} aria-hidden />
                    Cargá el QR en Ajustes
                  </div>
                )}
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm text-texto-suave">Alias del local</span>
                  <span className="font-semibold break-words">
                    {settings.payments.alias || "Sin alias cargado"}
                  </span>
                  {settings.payments.cvu && (
                    <span className="text-sm break-all text-texto-suave">
                      CVU {settings.payments.cvu}
                    </span>
                  )}
                  {settings.payments.alias && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-1 self-start"
                      onClick={() =>
                        navigator.clipboard
                          ?.writeText(settings.payments.alias)
                          .then(() => toast({ text: "Alias copiado" }))
                          .catch(() => toast({ text: "No se pudo copiar", tone: "error" }))
                      }
                    >
                      Copiar alias
                    </Button>
                  )}
                </div>
              </div>
              <Checkbox
                showLabel
                label="Verificada en el banco"
                detail="No entregues contra una captura."
                checked={verified}
                onChange={setVerified}
                trailing={<Key>V</Key>}
              />
            </div>
          )}
          {tab === "account" &&
            (fiado ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 rounded-card bg-fondo-suave p-4">
                  <Avatar name={fiado.customerName} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{fiado.customerName}</div>
                    <div className="text-sm text-texto-suave">
                      Saldo {formatMoney(fiado.balanceCents)} · límite{" "}
                      {formatMoney(fiado.limitCents)} · después{" "}
                      {formatMoney(fiado.balanceCents + Math.min(base, remaining))}
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => onPickCustomer?.()}>
                    Cambiar
                  </Button>
                </div>
                {(fiado.overdue ||
                  fiado.balanceCents + Math.min(base, remaining) > fiado.limitCents) && (
                  <Notice tone="warn">
                    {fiado.overdue ? "Tiene deuda vencida" : "Se pasa del límite"}:{" "}
                    {creditGrant === "allow"
                      ? "lo autorizás vos."
                      : pinOn
                        ? "pide PIN."
                        : "se fía igual y le llega un aviso al dueño."}
                  </Notice>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-fondo-suave p-4">
                <span>Para fiar hace falta un cliente.</span>
                <Button variant="secondary" onClick={() => onPickCustomer?.()}>
                  Elegir cliente
                  <Key>F5</Key>
                </Button>
              </div>
            ))}

          <div
            className={cx(
              "grid grid-cols-[minmax(0,1fr)] gap-4",
              tab === "cash" && "lg:grid-cols-[minmax(0,1fr)_11rem]",
            )}
          >
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-col gap-0.5 rounded-ui bg-fondo-suave px-4 py-3">
                <span className="text-sm text-texto-suave">
                  {tab === "cash"
                    ? typed === null
                      ? "Recibido en efectivo · justo"
                      : "Recibido en efectivo"
                    : `Cobrá con ${lower(METHOD_LABEL[method])}${extra > 0 ? ` · incluye recargo ${formatMoney(extra)}` : ""}`}
                </span>
                <output
                  className="tnum block text-3xl font-semibold tracking-tight"
                  aria-label="Monto"
                >
                  {formatMoney(shown)}
                </output>
              </div>
              {tab === "cash" && !wide && (
                <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
                  {quickCash}
                </div>
              )}
              <NumPad onKey={onKey} keyboard />
            </div>
            {tab === "cash" && wide && (
              <div className="flex flex-col gap-2">
                {/* Ctrl+1 a Ctrl+4 siguen andando; la lista de atajos (F1) los explica. */}
                <GroupLabel>Efectivo rápido</GroupLabel>
                {quickCash}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 bg-fondo-suave px-5 pt-4 pb-5 lg:col-start-1 lg:row-start-2 lg:justify-end lg:p-7">
          <GroupLabel>Ticket</GroupLabel>
          <Segmented
            fill
            label="Ticket"
            value={output}
            options={[
              { id: "print", label: "Imprimir" },
              { id: "share", label: "Compartir" },
              { id: "none", label: "Sin ticket" },
            ]}
            onChange={(o) => {
              setOutput(o);
              box.current?.focus();
            }}
          />
          <p className="pui-text pui-text--sm text-texto-suave">
            Es un ticket no fiscal. La factura electrónica llega más adelante.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-borde bg-superficie px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:flex-row lg:items-center lg:gap-7 lg:px-7 lg:py-4">
        <div className="flex items-baseline justify-between gap-3 lg:w-[17.5rem] lg:shrink-0 lg:flex-col lg:gap-0">
          <span className="text-texto-suave">Vuelto</span>
          <output
            className={cx(
              "tnum text-3xl leading-tight font-semibold tracking-tight lg:text-4xl",
              projectedChange > 0 ? "text-exito" : "text-texto-apagado",
            )}
            aria-label="Vuelto"
          >
            {formatMoney(projectedChange)}
          </output>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {blocked && remaining > 0 && (
            <div role="alert" className="text-sm font-semibold text-alerta">
              {blocked}
              {/* En el celular no hay teclas que nombrar. */}
              <span className="hidden lg:inline">
                {tab === "transfer" ? " (tecla V)" : " (F5)"}
              </span>
              .
            </div>
          )}
          <Button
            // "Agregar pago" y "Confirmar cobro" son dos botones distintos: el freno al doble
            // clic de cada uno no se come el clic del otro.
            key={adding ? "add" : "confirm"}
            size="xl"
            onClick={confirm}
            busy={busy}
            busyLabel="Cobrando…"
            disabled={remaining > 0 && Boolean(blocked)}
            className="w-full"
          >
            {adding ? "Agregar pago" : "Confirmar cobro"}
            <Key>Ctrl ⏎</Key>
          </Button>
        </div>
      </div>
    </Overlay>
  );
}
