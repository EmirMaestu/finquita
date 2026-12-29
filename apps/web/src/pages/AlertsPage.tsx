import {
  ALERT_LABEL,
  type AlertKindCode,
  formatDate,
  formatTime,
  toDateStr,
  todayAR,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "../app/session";
import { api } from "../data/api";
import { disablePush, enablePush, type PushState, pushState } from "../push";
import { IconBubble } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { FilterChip } from "../ui/Chip";
import { cx } from "../ui/cx";
import { List, Row } from "../ui/List";
import { keepMoney } from "../ui/Money";
import { Notice } from "../ui/Notice";
import { Page, PageHeader } from "../ui/Page";
import { EmptyState, ErrorState, SkeletonList } from "../ui/States";
import { toast } from "../ui/toast";
import { type Attention, AttentionList } from "./home/HomePage";

type AlertItem = {
  id: string;
  kind: AlertKindCode;
  severity: "info" | "warning" | "danger";
  title: string;
  body: string | null;
  status: string;
  read: boolean;
  path: string;
  createdAt: string;
};

const ICON = { info: Info, warning: TriangleAlert, danger: CircleAlert } as const;
const TONE = { info: "info", warning: "alerta", danger: "peligro" } as const;

const when = (iso: string) => {
  const d = new Date(iso);
  return toDateStr(d) === todayAR()
    ? formatTime(d)
    : `${formatDate(d).slice(0, 5)} ${formatTime(d)}`;
};

/** Activar las notificaciones en este dispositivo (en iPhone, con la app instalada). */
function PushCard() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  const toggle = useMutation({
    mutationFn: () => (state === "on" ? disablePush() : enablePush()),
    onSuccess: (s) => {
      setState(s);
      if (s === "on") toast({ text: "Listo: los avisos te llegan a este dispositivo" });
      if (s === "denied")
        toast({
          text: "El navegador bloqueó las notificaciones. Habilitalas en los ajustes del sistema.",
          tone: "error",
        });
    },
    onError: (e) => toast({ text: (e as Error).message, tone: "error" }),
  });
  if (!state || state === "unsupported") return null;
  return (
    <Notice
      aria-label="Notificaciones"
      role="region"
      tone="neutral"
      icon={BellRing}
      action={
        (state === "on" || state === "off") && (
          <Button
            variant={state === "on" ? "ghost" : "secondary"}
            size="sm"
            disabled={toggle.isPending}
            onClick={() => toggle.mutate()}
          >
            {state === "on" ? "Desactivar" : "Activar notificaciones"}
          </Button>
        )
      }
    >
      {state === "needs-install"
        ? "Para recibir avisos en el iPhone, agregá Mostrador a la pantalla de inicio desde Safari (Compartir → Agregar a inicio) y abrilo desde ahí."
        : state === "denied"
          ? "Las notificaciones están bloqueadas para esta app. Habilitalas en los ajustes del navegador."
          : state === "on"
            ? "Los avisos te llegan a este dispositivo."
            : "Recibí los avisos importantes en este dispositivo, aunque la app esté cerrada."}
    </Notice>
  );
}

/** Centro de avisos: sin leer o todos, por tipo; cada uno lleva a su pantalla, se pospone o se resuelve. */
export function AlertsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"open" | "unread">("open");
  const [kind, setKind] = useState("");
  const q = useQuery({
    queryKey: ["alerts", filter, kind],
    queryFn: () =>
      api<{ items: AlertItem[]; unread: number }>(
        `/api/alerts?filter=${filter}${kind ? `&kind=${kind}` : ""}`,
      ),
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["alerts"] });
    await qc.invalidateQueries({ queryKey: ["alerts-count"] });
  };
  const act = useMutation({
    mutationFn: ({
      id,
      action,
      hours,
    }: {
      id: string;
      action: "read" | "snooze" | "resolve";
      hours?: number;
    }) => api(`/api/alerts/${id}/${action}`, { body: action === "snooze" ? { hours } : {} }),
    onSuccess: async (_r, v) => {
      if (v.action === "snooze") toast({ text: "Pospuesto 4 horas: después vuelve a aparecer" });
      if (v.action === "resolve") toast({ text: "Resuelto" });
      await refresh();
    },
    onError: (e) => toast({ text: (e as Error).message, tone: "error" }),
  });
  const readAll = useMutation({
    mutationFn: () => api("/api/alerts/read-all", { body: {} }),
    onSuccess: refresh,
    onError: (e) => toast({ text: (e as Error).message, tone: "error" }),
  });
  // Todos los tipos, no solo los de los avisos cargados (con la lista vacía no había ninguno).
  const kinds = Object.keys(ALERT_LABEL) as AlertKindCode[];
  // Lo de "Requiere atención" de Inicio se calcula en vivo (no es un aviso): se muestra acá también.
  const role = useMe()?.member.role;
  const attention = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<{ attention: Attention[] }>("/api/dashboard"),
    enabled: role === "owner" || role === "manager",
  });
  return (
    <Page width="list">
      <PageHeader
        root
        title="Avisos"
        actions={
          !!q.data?.unread && (
            <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>
              Marcar todo como leído
            </Button>
          )
        }
      />
      <PushCard />
      {!!attention.data?.attention.length && <AttentionList items={attention.data.attention} />}
      {/* Los filtros, solo si hay avisos (o si ya se filtró): sin avisos no hay nada que filtrar. */}
      {(!!q.data?.items.length || filter !== "open" || !!kind) && (
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip active={filter === "open"} onClick={() => setFilter("open")}>
            Todos
          </FilterChip>
          <FilterChip active={filter === "unread"} onClick={() => setFilter("unread")}>
            Sin leer{q.data ? ` · ${q.data.unread}` : ""}
          </FilterChip>
          <select
            aria-label="Tipo"
            className="pui-input pui-input--sm pui-select w-full rounded-full sm:ml-auto sm:w-56"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">Todos los tipos</option>
            {(kind && !kinds.includes(kind as AlertKindCode)
              ? [...kinds, kind as AlertKindCode]
              : kinds
            ).map((k) => (
              <option key={k} value={k}>
                {ALERT_LABEL[k] ?? k}
              </option>
            ))}
          </select>
        </div>
      )}
      {q.isPending ? (
        <SkeletonList />
      ) : q.isError ? (
        <ErrorState message="Los avisos se ven con conexión." onRetry={() => q.refetch()} />
      ) : !q.data.items.length ? (
        attention.data?.attention.length ? (
          <p className="text-texto-suave">No hay otros avisos.</p>
        ) : (
          <EmptyState title="No hay avisos" body="Cuando algo necesite tu atención, aparece acá." />
        )
      ) : (
        <List card label="Lista de avisos">
          {q.data.items.map((a) => (
            <Row
              key={a.id}
              onClick={() => {
                if (!a.read) act.mutate({ id: a.id, action: "read" });
                navigate(a.path);
              }}
              leading={
                <span className="relative">
                  <IconBubble icon={ICON[a.severity] ?? Bell} tone={TONE[a.severity]} />
                  {!a.read && (
                    <span
                      role="img"
                      aria-label="Sin leer"
                      className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-superficie bg-peligro"
                    />
                  )}
                </span>
              }
              title={<span className={cx(a.read && "font-medium")}>{keepMoney(a.title)}</span>}
              detail={
                <>
                  {a.body && <span className="block">{keepMoney(a.body)}</span>}
                  {ALERT_LABEL[a.kind] ?? a.kind} · {when(a.createdAt)}
                </>
              }
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => act.mutate({ id: a.id, action: "snooze", hours: 4 })}
                    aria-label={`Posponer ${a.title}`}
                  >
                    Posponer 4 h
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => act.mutate({ id: a.id, action: "resolve" })}
                    aria-label={`Resolver ${a.title}`}
                  >
                    Resolver
                  </Button>
                </>
              }
            />
          ))}
        </List>
      )}
    </Page>
  );
}
