import { formatDate, formatMoney, formatQty, parseDecimal, plural } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Circle, CircleCheck, ClipboardCheck, Plus, ScanBarcode } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useGrant } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { localDb } from "../../data/db";
import { useLive } from "../../data/live";
import { fetchCategories } from "../../data/products";
import { useSettings } from "../../data/settings";
import { beep } from "../../scan/beep";
import { scanRouter } from "../../scan/GlobalScan";
import { useSyncStatus } from "../../sync/status";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { Chip, FilterChip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { SelectField, TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { NumPad } from "../../ui/NumPad";
import { Page, PageHeader } from "../../ui/Page";
import { Progress } from "../../ui/Progress";
import { Sheet } from "../../ui/Sheet";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { CategoryOptions } from "./CategoryOptions";

type CountRow = {
  id: string;
  name: string;
  status: "open" | "submitted" | "approved" | "cancelled";
  total: number;
  counted: number;
  assignedName: string | null;
  createdAt: string;
};
type CountLine = {
  id: string;
  productId: string;
  name: string;
  saleUnit: "unit" | "kg" | "100g";
  barcodes: string[];
  countedQty: number | null;
  status: string;
  systemQty?: number;
  differenceQty?: number | null;
  differenceCents?: number;
};
/**
 * Una diferencia muy grande (+99.951 latas) casi siempre es un error de tipeo: se marca para
 * revisarla en vez de pintarla de verde (ronda 3).
 */
function bigDifference(l: CountLine): boolean {
  const d = Math.abs(l.differenceQty ?? 0);
  return d >= 100 && d > 5 * Math.max(1, l.systemQty ?? 0);
}

type CountDetail = {
  id: string;
  name: string;
  status: CountRow["status"];
  reviewer: boolean;
  lines: CountLine[];
};

const STATUS: Record<CountRow["status"], [string, "info" | "alerta" | "ok" | "neutro"]> = {
  open: ["Contando", "info"],
  submitted: ["Para revisar", "alerta"],
  approved: ["Aprobado", "ok"],
  cancelled: ["Cancelado", "neutro"],
};

function NewCount({ onClose }: { onClose: (id?: string) => void }) {
  const cats = useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  // De la copia local: se actualiza cuando termina de bajar (la primera vez puede tardar).
  const { version } = useSyncStatus();
  const people = useLive(
    async () => (await localDb().members.toArray()).filter((m) => m.active !== false),
    [version],
    [],
  );
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"all" | "category" | "location">("category");
  const [categoryId, setCategoryId] = useState("");
  const [location, setLocation] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api<{ id: string }>("/api/counts", {
        body: {
          name: name.trim(),
          scope,
          ...(scope === "category" ? { categoryId } : {}),
          ...(scope === "location" ? { location } : {}),
          assignedTo: assignedTo || null,
        },
      }),
    onSuccess: (r) => onClose(r.id),
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo crear."),
  });
  return (
    <Sheet
      open
      onClose={() => onClose()}
      title="Nuevo conteo"
      footer={
        <Button
          className="flex-1"
          onClick={() => create.mutate()}
          disabled={!name.trim()}
          busy={create.isPending}
          busyLabel="Creando…"
        >
          Crear conteo
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Góndola 3, Infusiones"
        />
        <div className="pui-chips">
          <FilterChip active={scope === "all"} onClick={() => setScope("all")}>
            Todo
          </FilterChip>
          <FilterChip active={scope === "category"} onClick={() => setScope("category")}>
            Por categoría
          </FilterChip>
          <FilterChip active={scope === "location"} onClick={() => setScope("location")}>
            Por góndola
          </FilterChip>
        </div>
        {scope === "category" && (
          <SelectField
            label="Categoría"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">Elegí</option>
            <CategoryOptions categories={cats.data} />
          </SelectField>
        )}
        {scope === "location" && (
          <TextField
            label="Góndola o ubicación"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Góndola 3"
          />
        )}
        <SelectField
          label="Asignar a"
          value={assignedTo}
          onChange={(e) => setAssignedTo(e.target.value)}
        >
          <option value="">Sin asignar</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {String(p.name)}
            </option>
          ))}
        </SelectField>
        {error && (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        )}
      </div>
    </Sheet>
  );
}

/** Lista de conteos y alta. */
export function CountsPage() {
  const can = useCan("count_receive");
  const canCreate = useGrant("adjust_stock") === "allow";
  const canSettings = useCan("settings");
  const countsOn = useSettings().features.counts;
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const q = useQuery({
    queryKey: ["counts"],
    queryFn: () => api<CountRow[]>("/api/counts"),
    enabled: can,
  });
  if (!can) return <NoPermissionFor perm="count_receive" />;
  return (
    <Page width="list">
      <PageHeader
        title="Conteos de inventario"
        back={{ label: "Volver a Productos", to: "/productos" }}
        detail="Contás lo que hay en la góndola y se compara con el sistema"
        actions={
          canCreate && (
            <Button icon={<Plus aria-hidden />} onClick={() => setCreating(true)}>
              Nuevo conteo
            </Button>
          )
        }
      />
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState message="Los conteos se ven con conexión." onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState
          icon={<ClipboardCheck />}
          title="Todavía no hay conteos"
          body={
            !countsOn
              ? canSettings
                ? "Los conteos están apagados. Prendelos en Ajustes › Funciones y creá el primero."
                : "Los conteos están apagados: los prende el dueño en Ajustes › Funciones."
              : canCreate
                ? "Creá uno por categoría o por góndola y asignáselo a alguien."
                : "Los conteos los crea un encargado o el dueño y te los asigna: cuando haya uno para vos, aparece acá y en Inicio."
          }
          // "Nuevo conteo" ya está arriba: acá, solo el camino para prenderlos si están apagados.
          action={
            !countsOn && canSettings ? (
              <Button variant="secondary" onClick={() => navigate("/ajustes/funciones")}>
                Ir a Funciones
              </Button>
            ) : undefined
          }
        />
      ) : (
        <List card label="Conteos">
          {q.data.map((c) => (
            <Row
              key={c.id}
              title={c.name}
              detail={`${formatDate(new Date(c.createdAt))} · ${c.assignedName ?? "sin asignar"} · ${c.counted} de ${c.total}`}
              trailing={<Chip tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Chip>}
              chevron
              to={`/productos/conteos/${c.id}`}
            />
          ))}
        </List>
      )}
      {creating && (
        <NewCount
          onClose={(id) => {
            setCreating(false);
            if (id) navigate(`/productos/conteos/${id}`);
          }}
        />
      )}
    </Page>
  );
}

/** Teclado de cantidad para lo contado. */
function QtyEntry({
  line,
  onSave,
  onClose,
}: {
  line: CountLine;
  onSave: (q: number) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const kg = line.saleUnit !== "unit";
  const onKey = useCallback(
    (k: string) =>
      setTyped((t) =>
        k === "back"
          ? t.slice(0, -1)
          : k === ","
            ? kg && !t.includes(",")
              ? `${t},`
              : t
            : (t + k).slice(0, kg ? 7 : 5),
      ),
    [kg],
  );
  const n = parseDecimal(typed) ?? 0;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Enter" && typed) {
        e.preventDefault();
        onSave(n);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [typed, n, onSave]);
  return (
    <Sheet open onClose={onClose} title={line.name}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5 rounded-ui bg-fondo-suave px-4 py-3">
          <span className="text-sm text-texto-suave">Cantidad contada</span>
          <output
            aria-label="Cantidad contada"
            className="tnum text-4xl leading-none font-semibold tracking-tight"
          >
            {typed || "0"}
            {kg ? " kg" : ""}
          </output>
        </div>
        <NumPad onKey={onKey} decimal={kg} big />
        <Button size="xl" disabled={!typed} onClick={() => onSave(n)}>
          Guardar <Key>⏎</Key>
        </Button>
      </div>
    </Sheet>
  );
}

/** Los botones del conteo quedan a mano aunque la lista sea larga. */
const BAR =
  "sticky bottom-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+12px)] z-10 flex flex-wrap items-center gap-2 rounded-card border border-borde bg-superficie p-3 shadow-flota md:bottom-4 md:self-start";

/** Un conteo: modo conteo (ciego) mientras está abierto; revisión con diferencias para el encargado. */
export function CountPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const [entry, setEntry] = useState<CountLine | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const can = useCan("count_receive");
  const q = useQuery({
    queryKey: ["count", id],
    queryFn: () => api<CountDetail>(`/api/counts/${id}`),
    enabled: can,
  });
  // Si algo falla, se dice (antes no pasaba nada y parecía guardado).
  const failed = (e: unknown) =>
    toast({ text: e instanceof Error ? e.message : "No se pudo. Probá de nuevo.", tone: "error" });
  const save = useMutation({
    mutationFn: (a: { productId: string; countedQty: number }) =>
      api(`/api/counts/${id}/lines`, { method: "PUT", body: a }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["count", id] }),
    onError: failed,
  });
  const submit = useMutation({
    mutationFn: () => api(`/api/counts/${id}/submit`, { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["count", id] }),
    onError: failed,
  });
  const approve = useMutation({
    mutationFn: (lineIds?: string[]) =>
      api<{ approved: number; moved: number }>(`/api/counts/${id}/approve`, {
        body: lineIds ? { lineIds } : {},
      }),
    onSuccess: (r) => {
      toast({
        text: `Aprobado: ${plural(r.approved, "producto", "productos")}, ${r.moved} con diferencia`,
      });
      void qc.invalidateQueries({ queryKey: ["count", id] });
    },
    onError: failed,
  });
  const lines = q.data?.lines ?? [];
  const open = q.data?.status === "open";
  const byCode = useMemo(() => {
    const m = new Map<string, CountLine>();
    for (const l of lines) for (const c of l.barcodes) m.set(c, l);
    return m;
  }, [lines]);
  const scannedRef = useRef(false);
  useEffect(() => {
    if (!open) return;
    return scanRouter.claim(async (code) => {
      let l = byCode.get(code);
      if (!l) {
        const { findByCode } = await import("../../data/catalog");
        const p = await findByCode(code);
        l = lines.find((x) => x.productId === p?.id);
      }
      if (!l) {
        beep("error");
        toast({ text: "Ese producto no está en este conteo", tone: "error" });
        return;
      }
      beep("ok");
      scannedRef.current = scanRouter.isCameraOpen();
      scanRouter.closeCamera();
      setEntry(l);
    });
  }, [open, byCode, lines]);

  if (!can) return <NoPermissionFor perm="count_receive" />;
  if (q.isPending || q.isError)
    return (
      <Page width="list">
        <PageHeader title="Conteo" back={{ label: "Volver a Conteos", to: "/productos/conteos" }} />
        {q.isPending ? <SkeletonList /> : <ErrorState onRetry={() => q.refetch()} />}
      </Page>
    );
  const c = q.data;
  const counted = lines.filter((l) => l.countedQty !== null).length;
  const review = c.reviewer && c.status !== "open";

  const finish = async () => {
    const left = lines.length - counted;
    if (
      left &&
      !(await askConfirm({
        title: "¿Terminar el conteo?",
        body: `${left === 1 ? "Queda 1 producto" : `Quedan ${left} productos`} sin contar: van como "no contados". Lo revisa un encargado o el dueño.`,
        confirm: "Terminar igual",
        cancel: "Seguir contando",
      }))
    )
      return;
    submit.mutate();
  };
  const approveAll = async () => {
    const moved = lines.filter(
      (l) => l.countedQty !== null && l.systemQty !== undefined && l.countedQty !== l.systemQty,
    );
    const plus = moved.filter((l) => (l.countedQty ?? 0) > (l.systemQty ?? 0)).length;
    const minus = moved.length - plus;
    const big = moved.filter(bigDifference).length;
    if (
      moved.length &&
      !(await askConfirm({
        title: `¿Ajustar el stock de ${plural(moved.length, "producto", "productos")}?`,
        body: `${plus} ${plus === 1 ? "sube" : "suben"} y ${minus} ${minus === 1 ? "baja" : "bajan"}.${big ? ` ${big === 1 ? "Uno tiene" : `${big} tienen`} una diferencia muy grande: revisá que el número esté bien.` : ""} No se deshace.`,
        confirm: "Ajustar el stock",
      }))
    )
      return;
    approve.mutate(undefined);
  };

  return (
    <Page width="list">
      <PageHeader
        title={c.name}
        back={{ label: "Volver a Conteos", to: "/productos/conteos" }}
        detail={
          <>
            <output aria-label="Avance">
              {counted} de {lines.length}
            </output>{" "}
            {lines.length === 1 ? "producto contado" : "productos contados"}
          </>
        }
        actions={
          <Chip tone={STATUS[c.status][1]} size="md">
            {STATUS[c.status][0]}
          </Chip>
        }
      />
      {open && <Progress value={counted} max={lines.length} />}
      {open && (
        <Notice
          tone="info"
          icon={ScanBarcode}
          title="Escaneá cada producto y tipeá cuántos hay"
          action={
            <Button
              variant="secondary"
              icon={<Camera aria-hidden />}
              onClick={() => scanRouter.openCamera()}
            >
              Cámara
            </Button>
          }
        >
          Es un conteo ciego: no se ve el stock del sistema.
        </Notice>
      )}
      {!open && !review && (
        <Notice tone="ok" role="status">
          Listo: lo revisa un encargado o el dueño.
        </Notice>
      )}
      <List card label="Productos del conteo">
        {lines.map((l) => {
          const unit = l.saleUnit === "unit" ? "unit" : "kg";
          const pick = review && c.status === "submitted" && l.status === "pending";
          const big = bigDifference(l);
          const hasDiff = review && l.differenceQty != null;
          return (
            <Row
              key={l.id}
              leading={
                pick ? (
                  <Checkbox
                    label={`Elegir ${l.name}`}
                    checked={selected.has(l.id)}
                    onChange={(v) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (v) n.add(l.id);
                        else n.delete(l.id);
                        return n;
                      })
                    }
                  />
                ) : open ? (
                  l.countedQty !== null ? (
                    <CircleCheck size={24} className="text-exito" aria-label="Contado" />
                  ) : (
                    <Circle size={24} className="text-borde-fuerte" aria-label="Sin contar" />
                  )
                ) : undefined
              }
              title={l.name}
              detail={
                review && l.systemQty !== undefined
                  ? `Sistema ${formatQty(l.systemQty, unit)} · contado ${l.countedQty !== null ? formatQty(l.countedQty, unit) : "—"}`
                  : undefined
              }
              onClick={open ? () => setEntry(l) : undefined}
              trailing={
                hasDiff ? (
                  l.differenceQty ? (
                    <span
                      className={cx(
                        big ? "text-alerta" : l.differenceQty < 0 ? "text-peligro" : "text-exito",
                      )}
                    >
                      {l.differenceQty > 0 ? "+" : "−"}
                      {formatQty(Math.abs(l.differenceQty), unit)}
                    </span>
                  ) : (
                    <span className="font-normal text-texto-suave">Coincide</span>
                  )
                ) : l.countedQty !== null ? (
                  formatQty(l.countedQty, unit)
                ) : (
                  <span className="font-normal text-texto-suave">
                    {open ? "Contar" : "No contado"}
                  </span>
                )
              }
              trailingDetail={
                hasDiff && l.differenceCents
                  ? `${l.differenceCents > 0 ? "+" : "−"}${formatMoney(Math.abs(l.differenceCents))}`
                  : undefined
              }
              below={
                hasDiff && big ? (
                  <Notice tone="warn" className="mx-4 mb-3">
                    ¿Seguro? Revisalo: la diferencia es muy grande.
                  </Notice>
                ) : undefined
              }
            />
          );
        })}
      </List>
      {open && (
        <div className={BAR}>
          <Button size="lg" className="w-full sm:w-auto" onClick={finish} disabled={!counted}>
            Terminar conteo
          </Button>
        </div>
      )}
      {review && c.status === "submitted" && (
        <div className={BAR}>
          <Button
            variant="outline"
            onClick={() => approve.mutate([...selected])}
            disabled={!selected.size}
          >
            Aprobar elegidos
          </Button>
          <Button onClick={approveAll} busy={approve.isPending} busyLabel="Aprobando…">
            Aprobar todo
          </Button>
        </div>
      )}
      {entry && (
        <QtyEntry
          line={entry}
          onClose={() => setEntry(null)}
          onSave={(qty) => {
            save.mutate({ productId: entry.productId, countedQty: qty });
            setEntry(null);
            // Leído con la cámara: vuelve sola para el próximo producto.
            if (scannedRef.current) scanRouter.openCamera();
            scannedRef.current = false;
          }}
        />
      )}
    </Page>
  );
}
