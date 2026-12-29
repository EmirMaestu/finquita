import {
  closeResult,
  closingLines,
  countTotal,
  formatMoney,
  METHOD_LABEL,
  moneyInput,
  type PaymentMethodCode,
  parseMoney,
  shiftName,
  signedMoney,
} from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { EyeOff, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useMe } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { requestPin } from "../../auth/pinAuth";
import { closeShiftLocal, loadShiftView } from "../../cash/local";
import { useRegister } from "../../cash/useRegister";
import { localDb } from "../../data/db";
import { useSettings } from "../../data/settings";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { MoreFields } from "../../ui/MoreFields";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState, Skeleton } from "../../ui/States";
import { Stepper } from "../../ui/Stepper";
import { Steps } from "../../ui/Steps";
import { toast } from "../../ui/toast";
import { ClosingReceipt } from "./ClosingReceipt";

const OTHER: { method: "debit" | "credit" | "qr" | "transfer"; label: string }[] = [
  { method: "debit", label: "Débito (posnet)" },
  { method: "credit", label: "Crédito (posnet)" },
  { method: "qr", label: "QR y billetera" },
  { method: "transfer", label: "Transferencias" },
];

type Draft = {
  counts: Record<string, number>;
  other: Record<string, string>;
  note: string;
  left: string | null;
};
const DRAFT_KEY = "mostrador.closeDraft";
function loadDraft(shiftId: string | undefined, memberId: string | undefined): Draft | null {
  if (!shiftId || !memberId) return null;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft & { shiftId: string; memberId?: string };
    // Lo contado es de quien lo contó: otra persona que entra no hereda el arqueo a medias.
    return d.shiftId === shiftId && d.memberId === memberId ? d : null;
  } catch {
    return null;
  }
}
function saveDraft(shiftId: string, memberId: string, d: Draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ shiftId, memberId, ...d }));
  } catch {}
}
function clearDraft(shiftId: string, memberId: string) {
  if (loadDraft(shiftId, memberId)) localStorage.removeItem(DRAFT_KEY);
}

/** Arqueo ciego y cierre: se cuenta sin ver el esperado, se comparan los otros medios y se cierra. */
export function CloseShiftPage() {
  const can = useCan("shift");
  const me = useMe();
  const navigate = useNavigate();
  const { layout } = useViewport();
  const desktop = layout === "desktop" || layout === "wide";
  const settings = useSettings();
  const reg = useRegister();
  const shift = reg.shift;
  const [step, setStep] = useState<"count" | "result" | "done">("count");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [left, setLeft] = useState<string | null>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  // Lo contado sobrevive una recarga de la página (queda en el dispositivo hasta cerrar).
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!shift || !me || loadedFor.current === shift.id) return;
    loadedFor.current = shift.id;
    const d = loadDraft(shift.id, me.member.id);
    if (!d) return;
    setCounts(d.counts);
    setOther(d.other);
    setNote(d.note);
    setLeft(d.left);
  }, [shift, me]);
  useEffect(() => {
    if (shift && me && loadedFor.current === shift.id && step !== "done")
      saveDraft(shift.id, me.member.id, { counts, other, note, left });
  }, [shift, me, step, counts, other, note, left]);
  // Esc: del resultado vuelve a contar; contando, vuelve a Caja (lo contado queda guardado).
  useEffect(() => {
    if (step === "done") return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      if (step === "result") setStep("count");
      else navigate("/caja");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [step, navigate]);
  // Al pedir el resultado, se lleva la pantalla hasta él (en el celular quedaba abajo de todo).
  useEffect(() => {
    if (step === "result")
      document.querySelector("[aria-label='Resultado']")?.scrollIntoView?.({ block: "start" });
  }, [step]);
  const view = useQuery({
    queryKey: ["shift-close", shift?.id],
    queryFn: () => (shift ? loadShiftView(shift) : null),
    enabled: Boolean(shift),
  });

  if (!can) return <NoPermissionFor perm="shift" />;
  if (step === "done" && lines)
    return <ClosingReceipt lines={lines} onDone={() => navigate("/caja")} />;
  if (!reg.ready) return <Skeleton className="m-4 h-64 rounded-card lg:m-10" />;
  if (!shift) {
    return (
      <Page>
        <EmptyState
          icon={<Wallet />}
          title={`No hay un turno abierto en ${reg.registerName}`}
          body="Para hacer el arqueo primero hay que abrir la caja."
          action={<Button onClick={() => navigate("/caja")}>Ir a Caja</Button>}
        />
      </Page>
    );
  }

  const counted = countTotal(counts);
  const v = view.data;
  const system = Object.fromEntries(
    OTHER.map((o) => [
      o.method,
      v?.summary.byMethod[o.method as PaymentMethodCode].amountCents ?? 0,
    ]),
  );
  const countedOther = Object.fromEntries(
    OTHER.filter((o) => other[o.method] !== undefined && other[o.method] !== "").map((o) => [
      o.method,
      parseMoney(other[o.method] ?? "") ?? 0,
    ]),
  );
  // Un monto que no se entiende o es negativo se marca en su campo (y no deja ver el resultado).
  const otherErrors = Object.fromEntries(
    OTHER.map((o) => {
      const t = (other[o.method] ?? "").trim();
      if (!t) return [o.method, null];
      const c = parseMoney(t);
      return [
        o.method,
        c === null ? "Poné un monto, por ejemplo 12500" : c < 0 ? "No puede ser negativo" : null,
      ];
    }),
  ) as Record<string, string | null>;
  const otherInvalid = Object.values(otherErrors).some(Boolean);
  const isCashier = me?.member.role === "cashier";
  const othersShift = Boolean(me && shift.memberId !== me.member.id);
  const result = v
    ? closeResult({
        expectedCashCents: v.summary.expectedCashCents,
        countedCashCents: counted,
        system,
        counted: countedOther,
        toleranceCents: v.toleranceCents,
      })
    : null;
  const leftCents =
    left === null
      ? Math.min(counted, shift.openingFloatCents || 2_000_000)
      : (parseMoney(left) ?? 0);
  const withdrawn = Math.max(0, counted - leftCents);
  const needsNote = result?.overTolerance ?? false;
  const leftError =
    left !== null && left.trim() !== "" && parseMoney(left) === null
      ? "Poné un monto, por ejemplo 20000."
      : leftCents > counted
        ? `No puede quedar más de lo contado (${formatMoney(counted)}).`
        : null;

  const close = async () => {
    if (!me || !v || !result) return;
    if (needsNote && !note.trim()) return;
    // Un turno es de quien lo abrió: cerrarle el turno a otro, siendo cajero, pide PIN.
    if (othersShift && isCashier) {
      const a = await requestPin(
        "cash_movement",
        `Cerrar el turno que abrió ${reg.cashierName ?? "otra persona"} · pedido por ${me.member.name}.`,
        "Cerrar el turno de otro",
      );
      if (!a) return;
    }
    const otherMedia = Object.fromEntries(
      OTHER.map((o) => [
        o.method,
        {
          counted: countedOther[o.method] ?? system[o.method] ?? 0,
          expected: system[o.method] ?? 0,
        },
      ]),
    );
    try {
      await closeShiftLocal({
        memberId: me.member.id,
        shiftId: shift.id,
        countedCashCents: counted,
        counts,
        otherMedia,
        expectedCashCents: v.summary.expectedCashCents,
        note: note.trim() || null,
        leftFloatCents: leftCents,
      });
    } catch (e) {
      toast({
        text: `No se cerró: ${e instanceof Error ? e.message : "revisá los datos"}`,
        tone: "error",
        ms: 6000,
      });
      return;
    }
    const cashier =
      ((await localDb().members.get(shift.memberId))?.name as string | undefined) ?? me.member.name;
    setLines(
      closingLines(
        {
          business: me.business,
          registerName: reg.registerName,
          shiftLabel: shiftName(new Date(shift.openedAt)),
          cashier,
          closedBy: me.member.name,
          openedAt: new Date(shift.openedAt),
          closedAt: new Date(),
          lines: v.summary.lines,
          expectedCashCents: v.summary.expectedCashCents,
          countedCashCents: counted,
          differenceCents: result.cashDifferenceCents,
          byMethod: (Object.keys(METHOD_LABEL) as PaymentMethodCode[])
            .filter((m) => v.summary.byMethod[m].count > 0)
            .map((m) => ({
              label: METHOD_LABEL[m],
              amountCents: v.summary.byMethod[m].amountCents,
              count: v.summary.byMethod[m].count,
            })),
          salesCents: v.summary.salesCents,
          leftFloatCents: leftCents,
          withdrawnCents: withdrawn,
          note: note.trim() || null,
        },
        settings.tickets.width,
      ),
    );
    clearDraft(shift.id, me.member.id);
    setStep("done");
  };

  return (
    <Page>
      <PageHeader
        title="Arqueo y cierre"
        detail={[reg.registerName, shiftName(new Date(shift.openedAt)), reg.cashierName]
          .filter(Boolean)
          .join(" · ")}
        back={{ label: "Volver a Caja", to: "/caja" }}
      />
      <Steps steps={["Contar", "Resultado"]} current={step === "count" ? 0 : 1} />
      {/* Enter: en el conteo, "Ver resultado"; en el resultado, cerrar (ronda 3: con teclado). */}
      <section
        aria-label="Arqueo"
        className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[440px_minmax(0,1fr)]"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
          e.preventDefault();
          if (step === "count") {
            if (v && !otherInvalid) setStep("result");
          } else if (step === "result" && !leftError && !(needsNote && !note.trim())) void close();
        }}
      >
        <section
          aria-label="Contá el efectivo"
          className={cx(
            "pui-card pui-card--flush flex flex-col",
            // En el celular, el resultado ocupa la pantalla; "Volver a contar" trae los billetes.
            step === "result" && "hidden xl:flex",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 pt-5 pb-3">
            <h2 className="pui-title pui-title--sm">Contá el efectivo</h2>
            {settings.cash.blindCount ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-texto-suave">
                <EyeOff size={16} aria-hidden /> Conteo ciego: no ves el esperado
              </span>
            ) : (
              <span className="text-sm text-texto-suave">
                Esperado {formatMoney(v?.summary.expectedCashCents ?? 0)}
              </span>
            )}
          </div>
          {settings.cash.denominations.map((d, i) => {
            const n = counts[String(d)] ?? 0;
            return (
              <div
                key={d}
                className="grid min-h-15 grid-cols-[72px_1fr_84px] items-center gap-2 border-t border-borde px-5 lg:min-h-14 lg:grid-cols-[90px_1fr_110px] lg:gap-3"
              >
                <span className="tnum font-semibold">{formatMoney(d * 100)}</span>
                <Stepper
                  big
                  label={`billetes de ${formatMoney(d * 100)}`}
                  value={n}
                  autoFocus={desktop && i === 0 && step === "count"}
                  onChange={(x) => setCounts((c) => ({ ...c, [String(d)]: x }))}
                />
                <span className="tnum text-right text-texto-suave">
                  {n ? formatMoney(d * 100 * n) : ""}
                </span>
              </div>
            );
          })}
          <div className="flex items-center justify-between border-t border-borde bg-marca-suave px-5 py-4 text-sobre-marca-suave">
            <span className="font-semibold">Efectivo contado</span>
            <output aria-label="Efectivo contado" className="pui-money pui-money--lg">
              {formatMoney(counted)}
            </output>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section aria-label="Otros medios" className="pui-card flex flex-col gap-4 py-3">
            {/* Controlar los otros medios es opcional: plegado, el cierre se ve más corto. */}
            <MoreFields
              label="Controlar tarjeta, QR y transferencias (opcional)"
              open={Object.values(other).some((x) => x?.trim()) || otherInvalid}
            >
              <div className="text-sm text-texto-suave">
                Cargá el total de los cupones del posnet y de la app del banco. Lo que dejes vacío
                no se controla (queda como lo registró el sistema).
              </div>
              <div className="grid grid-cols-2 gap-3">
                {OTHER.map((o) => (
                  <TextField
                    key={o.method}
                    label={o.label}
                    inputMode="decimal"
                    value={other[o.method] ?? ""}
                    onChange={(e) => setOther((x) => ({ ...x, [o.method]: e.target.value }))}
                    placeholder="0"
                    error={otherErrors[o.method]}
                  />
                ))}
              </div>
            </MoreFields>
          </section>
          {step === "count" && (
            <div className="flex flex-col gap-3">
              <Button size="lg" onClick={() => setStep("result")} disabled={!v || otherInvalid}>
                Ver resultado {desktop && <Key>Enter</Key>}
              </Button>
              {!v && (
                <span className="text-center text-sm text-texto-suave">
                  {view.isError ? "No pudimos cargar el turno." : "Cargando el turno…"}
                </span>
              )}
              {v && otherInvalid && (
                <Notice tone="error">Revisá los montos de otros medios.</Notice>
              )}
            </div>
          )}

          {step === "result" && result && (
            <section aria-label="Resultado" className="pui-card flex scroll-mt-24 flex-col gap-5">
              <div className="flex flex-col items-start gap-1">
                <h2 className="pui-title pui-title--sm">Resultado</h2>
                <span
                  className={cx(
                    "pui-money pui-money--lg",
                    result.cashDifferenceCents < 0 && "text-peligro",
                    result.cashDifferenceCents > 0 && "text-exito",
                  )}
                >
                  {result.cashDifferenceCents === 0
                    ? "La caja da justo"
                    : `${result.cashDifferenceCents < 0 ? "Faltan" : "Sobran"} ${formatMoney(Math.abs(result.cashDifferenceCents))}`}
                </span>
              </div>
              <div className="pui-table-wrap">
                <table className="pui-table">
                  <thead>
                    <tr>
                      <th>Medio</th>
                      <th className="is-num hidden sm:table-cell">Sistema</th>
                      <th className="is-num">Contado</th>
                      <th className="is-num">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r) => (
                      <tr key={r.method}>
                        <td>
                          {r.label}
                          <span className="block text-texto-suave sm:hidden">
                            Sistema {formatMoney(r.systemCents)}
                          </span>
                        </td>
                        <td className="is-num hidden text-texto-suave sm:table-cell">
                          {formatMoney(r.systemCents)}
                        </td>
                        <td className="is-num">{formatMoney(r.countedCents)}</td>
                        <td
                          className={cx(
                            "is-num font-semibold",
                            r.differenceCents > 0
                              ? "text-exito"
                              : r.differenceCents < 0
                                ? "text-peligro"
                                : "",
                          )}
                        >
                          {signedMoney(r.differenceCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {needsNote && (
                <Notice
                  tone="error"
                  role="alert"
                  title={`${result.cashDifferenceCents < 0 ? "Faltan" : "Sobran"} ${formatMoney(Math.abs(result.cashDifferenceCents))} en efectivo, más que la tolerancia de ${formatMoney(v?.toleranceCents ?? 0)}`}
                >
                  El comentario es obligatorio y el dueño recibe un aviso.
                </Notice>
              )}
              <div>
                <TextField
                  label={needsNote ? "Comentario (obligatorio)" : "Comentario"}
                  autoFocus
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="¿Qué pasó?"
                  error={needsNote && !note.trim() ? "Contá qué pasó para poder cerrar." : null}
                />
              </div>
              <div className="grid items-end gap-4 sm:grid-cols-2">
                <TextField
                  label="Queda de fondo para el próximo turno"
                  inputMode="decimal"
                  value={left ?? moneyInput(leftCents)}
                  onChange={(e) => setLeft(e.target.value)}
                  error={leftError}
                />
                <div className="flex flex-col gap-0.5 self-start rounded-ui bg-neutro px-4 py-2.5">
                  <span className="text-sm text-texto-medio">Se retira a la caja fuerte</span>
                  <span className="pui-money text-xl">{formatMoney(withdrawn)}</span>
                </div>
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={() => setStep("count")}>
                  Volver a contar
                </Button>
                <Button
                  onClick={() => void close()}
                  disabled={Boolean(leftError) || (needsNote && !note.trim())}
                  locked={othersShift && isCashier}
                >
                  {me?.member.role === "owner" ? "Cerrar turno" : "Cerrar turno y avisar al dueño"}
                  {desktop && <Key>Enter</Key>}
                </Button>
              </div>
            </section>
          )}
        </div>
      </section>
    </Page>
  );
}
