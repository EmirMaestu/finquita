import {
  formatDate,
  formatMoney,
  formatPercent,
  PERIOD_LABEL,
  type PeriodPreset,
  parseMoney,
  type Report,
  type ReportCell,
  type ReportColumn,
  todayAR,
  writeXlsx,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  Download,
  FileSpreadsheet,
  HandCoins,
  type LucideIcon,
  Package,
  Percent,
  Scale,
  Share2,
  Trash2,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useGrant, useMe } from "../../app/session";
import { ApiError, api, downloadFile } from "../../data/api";
import { IconBubble } from "../../ui/Avatar";
import { BarChart } from "../../ui/BarChart";
import { Button, IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FilterChip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { keepMoney } from "../../ui/Money";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { NavTabs } from "../../ui/Segmented";
import { Stat, Stats } from "../../ui/Stat";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";

const ICON: Record<Kind, LucideIcon> = {
  sales: TrendingUp,
  profitability: Percent,
  stock: Package,
  cash: Wallet,
  purchases: Truck,
  credit: HandCoins,
  result: Scale,
};

type Kind = "sales" | "profitability" | "stock" | "cash" | "purchases" | "credit" | "result";
type Loaded = Report & { kind: Kind; range: { from: string; to: string } };

const KINDS: { kind: Kind; title: string; question: string; profit?: boolean; period?: boolean }[] =
  [
    { kind: "sales", title: "Ventas", question: "¿Cuánto vendí y cuándo?", period: true },
    {
      kind: "profitability",
      title: "Rentabilidad",
      question: "¿Dónde gano y dónde pierdo?",
      profit: true,
      period: true,
    },
    { kind: "stock", title: "Stock", question: "¿Cuánta plata tengo en la góndola?", period: true },
    { kind: "cash", title: "Caja", question: "¿Cuadran los turnos?", period: true },
    {
      kind: "purchases",
      title: "Compras",
      question: "¿A quién le compro y cuánto aumenta?",
      period: true,
    },
    { kind: "credit", title: "Fiado", question: "¿Cuánta plata tengo en la calle?" },
    {
      kind: "result",
      title: "Resultado del mes",
      question: "¿Gané plata este mes?",
      profit: true,
      period: true,
    },
  ];
const PRESETS: PeriodPreset[] = ["today", "yesterday", "7d", "month", "last_month", "custom"];

function fmt(
  v: ReportCell,
  kind?: ReportColumn["kind"] | "money" | "int" | "percent" | "qty",
): string {
  if (v == null) return "—";
  if (typeof v === "string") return kind === "date" ? formatDate(v) : v;
  switch (kind) {
    case "money":
      return v < 0 ? `−${formatMoney(-v)}` : formatMoney(v);
    case "percent":
      return `${v < 0 ? "−" : ""}${formatPercent(Math.abs(v))}`;
    case "qty":
      // La tabla no dice si es por unidad o por kilo: un promedio de 95,9 huevos no son kilos.
      return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(v);
    default:
      return new Intl.NumberFormat("es-AR").format(v);
  }
}

function useReport(kind: Kind, params: URLSearchParams, enabled = true) {
  const qs = new URLSearchParams();
  for (const k of ["preset", "from", "to", "categoryId"]) {
    const v = params.get(k);
    if (v) qs.set(k, v);
  }
  if (!qs.get("preset")) qs.set("preset", "month");
  return useQuery({
    queryKey: ["report", kind, qs.toString()],
    queryFn: () => api<Loaded>(`/api/reports/${kind}?${qs}`),
    enabled,
  });
}

/** Excel o CSV con todas las tablas del reporte, una debajo de la otra. */
function exportRows(r: Loaded): (string | number | null)[][] {
  const out: (string | number | null)[][] = [
    [r.question],
    [`${formatDate(r.range.from)} al ${formatDate(r.range.to)}`],
    [r.headline.label, r.headline.value / (r.headline.kind === "money" ? 100 : 1)],
    [],
  ];
  for (const t of r.tables) {
    out.push([t.title]);
    out.push(t.columns.map((c) => c.label));
    for (const row of t.rows)
      out.push(
        t.columns.map((c) => {
          const v = row[c.key] ?? null;
          return typeof v === "number" && c.kind === "money"
            ? v / 100
            : typeof v === "number" && c.kind === "percent"
              ? v / 10000
              : v;
        }),
      );
    out.push([]);
  }
  return out;
}

function save(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const chartEmpty = (c: NonNullable<Report["chart"]>) =>
  c.points.every((p) => !p.value && !p.previous);

const canShareFiles = (() => {
  try {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    return Boolean(
      nav.canShare?.({ files: [new File(["x"], "x.xlsx", { type: "application/octet-stream" })] }),
    );
  } catch {
    return false;
  }
})();

function Bars({ chart }: { chart: NonNullable<Report["chart"]> }) {
  const total = chart.points.reduce((a, p) => a + p.value, 0);
  const best = chart.points.reduce<(typeof chart.points)[number] | null>(
    (b, p) => (p.value > 0 && (!b || p.value > b.value) ? p : b),
    null,
  );
  const byDay = chart.points.some((p) => p.previous != null);
  return (
    <Card
      title={chart.label}
      detail={
        byDay && best && total > 0
          ? keepMoney(`Mejor día: ${best.label}, con ${formatMoney(best.value)}`)
          : undefined
      }
    >
      <BarChart
        label={chart.label}
        points={chart.points}
        valueLabel={byDay ? "Este período" : "Deuda"}
        previousLabel={byDay ? "Período anterior" : undefined}
      />
    </Card>
  );
}

const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Qué días y a qué hora se vende más. Al pasar o tocar un cuadro dice cuánto. */
function Heatmap({ grid }: { grid: number[][] }) {
  const [on, setOn] = useState<{ d: number; h: number } | null>(null);
  const used = grid.flatMap((row) => row.flatMap((v, h) => (v ? [h] : [])));
  const from = Math.min(8, ...used);
  const to = Math.max(21, ...used);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => i + from);
  const max = Math.max(1, ...grid.flat());
  let peak = { d: 1, h: from };
  for (const [d, row] of grid.entries())
    for (const [h, v] of row.entries()) if (v > (grid[peak.d]?.[peak.h] ?? 0)) peak = { d, h };
  const at = on ?? peak;
  const name = `${DAY_NAMES[at.d]} a las ${at.h} h`;
  return (
    <Card
      title="Cuándo se vende más"
      label="Mapa de calor día por hora"
      detail={
        <output>
          {on ? name : `El mejor momento: ${name.toLowerCase()}`} ·{" "}
          {keepMoney(formatMoney(grid[at.d]?.[at.h] ?? 0))}
        </output>
      }
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0.5 text-xs"
        onPointerLeave={() => setOn(null)}
      >
        <thead>
          <tr>
            <th className="w-9">
              <span className="pui-sr">Día</span>
            </th>
            {hours.map((h) => (
              <th
                key={h}
                className={cx(
                  "font-normal text-texto-suave tabular-nums",
                  (h - from) % 3 !== 0 && "max-sm:text-transparent",
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <tr key={d}>
              <th className="text-left font-normal text-texto-suave">{DAYS[d]}</th>
              {hours.map((h) => {
                const v = grid[d]?.[h] ?? 0;
                return (
                  <td
                    key={h}
                    onPointerEnter={() => setOn({ d, h })}
                    onPointerDown={() => setOn({ d, h })}
                    className={cx(
                      "h-6 rounded-sm p-0 sm:h-7",
                      at.d === d && at.h === h && "outline-2 outline-offset-1 outline-marca",
                    )}
                    style={{
                      background: v
                        ? `color-mix(in srgb, var(--pui-ink) ${Math.round(12 + (v / max) * 88)}%, var(--pui-surface))`
                        : "var(--pui-fog)",
                    }}
                  >
                    <span className="pui-sr">{formatMoney(v)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div aria-hidden className="flex items-center gap-2 text-xs text-texto-suave">
        Menos
        <span
          className="h-2 w-24 rounded-full"
          style={{
            background:
              "linear-gradient(90deg, color-mix(in srgb, var(--pui-ink) 12%, var(--pui-surface)), var(--pui-ink))",
          }}
        />
        Más
      </div>
    </Card>
  );
}

function FixedExpenses() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["fixed-expenses"],
    queryFn: () => api<{ id: string; name: string; monthlyCents: number }[]>("/api/fixed-expenses"),
  });
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const done = async () => {
    await qc.invalidateQueries({ queryKey: ["fixed-expenses"] });
    await qc.invalidateQueries({ queryKey: ["report", "result"] });
  };
  const add = useMutation({
    mutationFn: () =>
      api("/api/fixed-expenses", {
        body: { name: name.trim(), monthlyCents: parseMoney(amount) ?? 0 },
      }),
    onSuccess: async () => {
      setName("");
      setAmount("");
      await done();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo agregar.", tone: "error" }),
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/api/fixed-expenses/${id}`, { method: "DELETE" }),
    onSuccess: done,
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo borrar.", tone: "error" }),
  });
  const ready = Boolean(name.trim()) && (parseMoney(amount) ?? 0) > 0;
  return (
    <Card
      title="Gastos fijos del mes"
      label="Gastos fijos"
      detail="Lo que se paga por fuera de la caja: alquiler, servicios, sueldos. Se reparte por día."
    >
      {Boolean(list.data?.length) && (
        <ul className="pui-list pui-list--divided" aria-label="Gastos cargados">
          {(list.data ?? []).map((f) => (
            <li key={f.id} className="flex min-h-14 items-center gap-3">
              <span className="min-w-0 flex-1 font-medium">{f.name}</span>
              <span className="tnum font-semibold">{formatMoney(f.monthlyCents)}</span>
              <IconButton
                label={`Borrar ${f.name}`}
                onClick={async () => {
                  const ok = await askConfirm({
                    title: `¿Borrar “${f.name}” de los gastos fijos?`,
                    body: "Deja de restarse en el resultado del mes.",
                    confirm: "Borrar",
                    danger: true,
                  });
                  if (ok) del.mutate(f.id);
                }}
              >
                <Trash2 aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !add.isPending) add.mutate();
        }}
      >
        <TextField
          label="Concepto"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Alquiler"
          className="min-w-40 flex-1"
        />
        <TextField
          label="Por mes"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="150000"
          className="w-36"
        />
        <Button variant="secondary" type="submit" size="lg" disabled={!ready} busy={add.isPending}>
          Agregar
        </Button>
      </form>
    </Card>
  );
}

/** "Costo $ 100", pero "45 %" y "Caja 1" solos: ahí el rótulo repetiría lo mismo. */
function cellText(c: ReportColumn, v: ReportCell): string {
  const text = keepMoney(fmt(v, c.kind));
  return c.label === "%" || text.toLowerCase().startsWith(c.label.toLowerCase())
    ? text
    : `${c.label.replace(/ %$/, "")} ${text}`;
}

const isNumber = (c: ReportColumn) => Boolean(c.kind && c.kind !== "text" && c.kind !== "date");
const MAX_ROWS = 200;

/** Una tabla del reporte: filas en el celular, tabla en la compu. */
function ReportTable({
  t,
  onDrill,
}: {
  t: Report["tables"][number];
  onDrill: (param: string, value: string) => void;
}) {
  const wide = useWide();
  const rows = t.rows.slice(0, MAX_ROWS).map((row, i) => {
    const id = t.drill ? (row[t.drill.column] as string | null) : null;
    const { param } = t.drill ?? { param: "" };
    return {
      row,
      key: `${t.key}:${i}`,
      go: id && id !== "none" ? () => onDrill(param, id) : undefined,
      total: row.name === "Resultado",
    };
  });
  const [first, ...rest] = t.columns;
  if (!first) return null;
  // En el celular el dato que más importa (el primer monto) va a la derecha; el resto, abajo.
  const main = rest.find((c) => c.kind === "money") ?? rest[0];
  return (
    <Card title={t.title} flush>
      {!rows.length ? (
        <p className="px-5 pb-5 text-texto-suave">Nada en este período.</p>
      ) : wide ? (
        <div className="overflow-x-auto">
          <table className="pui-table border-t border-borde [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5">
            <thead>
              <tr>
                {t.columns.map((c, i) => (
                  <th key={c.key} className={cx(i > 0 && isNumber(c) && "is-num")}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, key, go, total }) => (
                <tr
                  key={key}
                  onClick={go}
                  className={cx(go && "cursor-pointer hover:bg-paso", total && "font-semibold")}
                >
                  {t.columns.map((c, i) => {
                    const text = fmt(row[c.key] ?? null, c.kind);
                    return (
                      <td
                        key={c.key}
                        className={cx(
                          i === 0 && "font-medium",
                          i > 0 && isNumber(c) && "is-num",
                          isLoss(row[c.key], c) && "text-peligro",
                        )}
                      >
                        {i === 0 && go ? (
                          <button
                            type="button"
                            className="pui-link text-left"
                            onClick={(e) => {
                              e.stopPropagation();
                              go();
                            }}
                          >
                            {text}
                          </button>
                        ) : (
                          text
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <List divided label={t.title} className="border-t border-borde">
          {rows.map(({ row, key, go, total }) => (
            <Row
              key={key}
              onClick={go}
              chevron={Boolean(go)}
              title={fmt(row[first.key] ?? null, first.kind)}
              detail={rest
                .filter((c) => c !== main && row[c.key] != null && row[c.key] !== "")
                .map((c) => cellText(c, row[c.key] ?? null))
                .join(" · ")}
              trailing={
                main && (
                  <span
                    className={cx(
                      isLoss(row[main.key], main) && "text-peligro",
                      total && "text-lg font-semibold",
                    )}
                  >
                    {fmt(row[main.key] ?? null, main.kind)}
                  </span>
                )
              }
              trailingDetail={main && main.kind !== "money" ? main.label.toLowerCase() : undefined}
            />
          ))}
        </List>
      )}
      {t.rows.length > MAX_ROWS && (
        <p className="border-t border-borde px-5 py-3 text-sm text-texto-suave">
          Se ven las primeras {MAX_ROWS} de {t.rows.length}. En el Excel están todas.
        </p>
      )}
    </Card>
  );
}

const isLoss = (v: ReportCell | undefined, c: ReportColumn) =>
  typeof v === "number" && v < 0 && (c.kind === "money" || c.kind === "percent");

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function ExportButtons({ r, kind, title }: { r: Loaded; kind: Kind; title?: string }) {
  const name = `${kind}-${r.range.from}.xlsx`;
  const data = () => writeXlsx(exportRows(r), title) as BlobPart;
  return (
    <div className="flex flex-wrap gap-2" data-print-hide>
      <Button
        variant="outline"
        icon={<FileSpreadsheet aria-hidden />}
        onClick={() => save(data(), XLSX, name)}
      >
        Descargar Excel
      </Button>
      {kind === "sales" && (
        <Button
          variant="ghost"
          icon={<Download aria-hidden />}
          onClick={() =>
            downloadFile(
              `/api/sales-export?preset=custom&from=${r.range.from}&to=${r.range.to}&format=xlsx`,
              `ventas-${r.range.from}-a-${r.range.to}.xlsx`,
            )
          }
        >
          Ventas con detalle
        </Button>
      )}
      {/* Compartir solo donde el equipo comparte archivos (el celular); si no, sobra. */}
      {canShareFiles && (
        <Button
          variant="ghost"
          icon={<Share2 aria-hidden />}
          onClick={() => {
            // En el celular, el archivo va directo a WhatsApp o al mail.
            const file = new File([data()], name, { type: XLSX });
            const nav = navigator as Navigator & {
              canShare?: (d: ShareData) => boolean;
              share?: (d: ShareData) => Promise<void>;
            };
            if (nav.share && nav.canShare?.({ files: [file] }))
              void nav.share({ files: [file], title }).catch(() => {});
            else toast({ text: "Este equipo no comparte archivos: usá Descargar." });
          }}
        >
          Compartir
        </Button>
      )}
    </div>
  );
}

function Delta({ h, short }: { h: Report["headline"]; short?: boolean }) {
  if (h.deltaBp == null) return null;
  const up = h.deltaBp >= 0;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cx("pui-delta", up ? "pui-delta--good" : "pui-delta--bad")}>
      <Arrow aria-hidden />
      {fmt(h.deltaBp, "percent")}
      {!short && (
        <span className="font-normal text-texto-suave">
          contra el período anterior ({keepMoney(fmt(h.previous ?? 0, h.kind))})
        </span>
      )}
    </span>
  );
}

function ReportView({ kind }: { kind: Kind }) {
  const [params, setParams] = useSearchParams();
  const meta = KINDS.find((k) => k.kind === kind);
  const q = useReport(kind, params);
  const preset = (params.get("preset") as PeriodPreset | null) ?? "month";
  const set = (patch: Record<string, string | null>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch))
        if (v == null) n.delete(k);
        else n.set(k, v);
      return n;
    });
  const r = q.data;
  return (
    <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
      {meta?.period && (
        <div className="flex flex-col gap-3">
          <fieldset
            className="pui-chips max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none]"
            aria-label="Período"
          >
            {PRESETS.map((p) => (
              <FilterChip
                key={p}
                active={preset === p}
                onClick={() =>
                  set({
                    preset: p,
                    ...(p === "custom"
                      ? {
                          from: params.get("from") ?? todayAR(),
                          to: params.get("to") ?? todayAR(),
                        }
                      : { from: null, to: null }),
                  })
                }
              >
                {PERIOD_LABEL[p]}
              </FilterChip>
            ))}
          </fieldset>
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-96">
              <TextField
                label="Desde"
                type="date"
                value={params.get("from") ?? ""}
                onChange={(e) => set({ from: e.target.value })}
              />
              <TextField
                label="Hasta"
                type="date"
                value={params.get("to") ?? ""}
                onChange={(e) => set({ to: e.target.value })}
              />
            </div>
          )}
        </div>
      )}
      {q.isPending ? (
        <div role="status" aria-label="Cargando" className="flex flex-col gap-5">
          <Skeleton className="h-20 w-64" />
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      ) : q.isError ? (
        <ErrorState message="Los reportes se ven con conexión." onRetry={() => q.refetch()} />
      ) : r ? (
        <>
          <section
            aria-label="Respuesta"
            className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-texto-suave">{r.headline.label}</span>
              <span
                className={cx(
                  "pui-money pui-money--hero",
                  r.headline.kind === "money" && r.headline.value < 0 && "text-peligro",
                )}
              >
                {fmt(r.headline.value, r.headline.kind)}
              </span>
              <Delta h={r.headline} />
              {r.headline.hint && <span className="text-texto-suave">{r.headline.hint}</span>}
            </div>
            <ExportButtons r={r} kind={kind} title={meta?.title} />
          </section>
          {Boolean(r.stats?.length) && (
            <Stats>
              {r.stats?.map((s) => (
                <Stat
                  key={s.label}
                  label={s.label}
                  value={fmt(s.value, s.kind)}
                  tone={s.kind === "money" && s.value < 0 ? "peligro" : undefined}
                />
              ))}
            </Stats>
          )}
          {params.get("categoryId") && (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3 self-start"
              icon={<ChevronLeft aria-hidden />}
              onClick={() => set({ categoryId: null })}
            >
              Todas las categorías
            </Button>
          )}
          {/* Sin nada en el período, los gráficos vacíos no se muestran. */}
          {r.chart && !chartEmpty(r.chart) && <Bars chart={r.chart} />}
          {r.chart?.grid?.flat().some(Boolean) && <Heatmap grid={r.chart.grid} />}
          {kind === "result" && <FixedExpenses />}
          {r.tables.map((t) => (
            <ReportTable
              key={t.key}
              t={t}
              onDrill={(param, value) => set({ [param || "categoryId"]: value })}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

/** Un reporte en la lista del celular: la pregunta y ya la respuesta. */
function ReportRow({ k, to }: { k: (typeof KINDS)[number]; to: string }) {
  const [params] = useSearchParams();
  const q = useReport(k.kind, params);
  return (
    <Row
      to={to}
      leading={<IconBubble icon={ICON[k.kind]} />}
      title={k.title}
      detail={k.question}
      trailing={
        q.data ? (
          <span
            className={cx(
              q.data.headline.kind === "money" && q.data.headline.value < 0 && "text-peligro",
            )}
          >
            {fmt(q.data.headline.value, q.data.headline.kind)}
          </span>
        ) : q.isError ? (
          <span className="font-normal text-texto-suave">—</span>
        ) : (
          <Skeleton className="h-4 w-20" />
        )
      }
      trailingDetail={q.data && <Delta h={q.data.headline} short />}
    />
  );
}

/** Reportes: cada uno responde una pregunta del dueño. */
export function ReportsPage() {
  const me = useMe();
  const grant = useGrant("reports");
  const profit = useGrant("reports_profitability") === "allow";
  const wide = useWide();
  const { kind } = useParams();
  const [params] = useSearchParams();
  if (grant === "deny") return <NoPermissionFor perm="reports" />;
  const list = KINDS.filter((k) => (grant === "own" ? k.kind === "sales" : !k.profit || profit));
  if (!list.length)
    return (
      <EmptyState
        title="No hay reportes para tu usuario"
        body="Los reportes los ven el dueño y el encargado; el cajero ve solo sus ventas."
      />
    );
  const current = list.find((k) => k.kind === kind) ?? (wide ? list[0] : undefined);
  // El período elegido se mantiene al pasar de un reporte a otro.
  const keep = new URLSearchParams();
  for (const p of ["preset", "from", "to"]) {
    const v = params.get(p);
    if (v) keep.set(p, v);
  }
  const to = (k: string) => `/reportes/${k}${keep.size ? `?${keep}` : ""}`;
  return (
    <Page>
      {!wide && current ? (
        <PageHeader
          title={current.title}
          detail={current.question}
          back={{ label: "Volver a Reportes", to: "/reportes" }}
        />
      ) : (
        <PageHeader root title="Reportes" detail={wide ? current?.question : undefined} />
      )}
      {me?.member.role === "cashier" && <Notice>Solo tus ventas: lo que cobraste vos.</Notice>}
      {wide && list.length > 1 && (
        <NavTabs
          label="Reportes"
          // Sin reporte en la ruta se abre el primero: su solapa apunta a esta misma pantalla.
          items={list.map((k, i) => ({
            to: !kind && i === 0 ? "/reportes" : to(k.kind),
            label: k.title,
          }))}
        />
      )}
      {current ? (
        <ReportView key={current.kind} kind={current.kind} />
      ) : (
        <List label="Reportes" divided>
          {list.map((k) => (
            <ReportRow key={k.kind} k={k} to={to(k.kind)} />
          ))}
        </List>
      )}
    </Page>
  );
}
