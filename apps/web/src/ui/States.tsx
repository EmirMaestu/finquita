import { CloudOff, Inbox, Lock, TriangleAlert, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cx } from "./cx";
import { Notice } from "./Notice";
import { useWide } from "./useMedia";

/** Esqueleto de carga. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("pui-skel", className)} />;
}

const WIDTHS = ["w-2/5", "w-3/5", "w-1/2", "w-1/3"];

/** Lista cargando: la forma de las filas que vienen, para que nada salte. */
export function SkeletonList({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Cargando" className={cx("flex flex-col", className)}>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: filas fijas de esqueleto
        <div key={i} aria-hidden className="flex min-h-16 items-center gap-3.5 px-3">
          <Skeleton className="pui-skel--circle shrink-0" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cx("h-4", WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Estado vacío con la primera acción. */
export function EmptyState({
  title,
  body,
  action,
  icon,
  small,
  as: Title = "div",
}: {
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  /** Dentro de una tarjeta o un panel. */
  small?: boolean;
  /** "h1" cuando es lo único en la pantalla. */
  as?: "div" | "h1" | "h2";
}) {
  return (
    <div className={cx("pui-empty", small && "pui-empty--sm")}>
      <span className="pui-empty__icon" aria-hidden>
        {icon ?? <Inbox />}
      </span>
      <Title className="pui-empty__title">{title}</Title>
      {body && <div className="text-pretty">{body}</div>}
      {action && <div className="pui-empty__actions">{action}</div>}
    </div>
  );
}

/** Error con Reintentar: dice qué hacer, no qué falló adentro. */
export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <div role="alert" className={cx("pui-empty pui-empty--sm", !offline && "pui-empty--error")}>
      <span className="pui-empty__icon" aria-hidden>
        {offline ? <CloudOff /> : <TriangleAlert />}
      </span>
      <div className="pui-empty__title">No pudimos cargar esto</div>
      <div className="text-pretty">
        {offline
          ? (message ?? "Sin conexión: se ve al volver internet.")
          : "Algo falló al cargar. Probá de nuevo; si sigue, avisale al dueño."}
      </div>
      {onRetry && (
        <div className="pui-empty__actions">
          <Button variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      )}
    </div>
  );
}

/** Sin permiso: dice qué rol puede. */
export function NoPermission({ who }: { who: string }) {
  const wide = useWide();
  return (
    <EmptyState
      as={wide ? "h1" : "h2"}
      icon={<Lock />}
      // Sirve para ver y para hacer (vender, ajustar), no solo para "ver esto".
      title="Tu usuario no tiene permiso para esto"
      body={`Lo puede usar: ${who}. Si lo necesitás, pedíselo al dueño.`}
    />
  );
}

/** Banner de sin conexión: lo que se ve es la última copia. */
export function OfflineBanner({ children }: { children?: ReactNode }) {
  return (
    <Notice tone="warn" role="status" icon={WifiOff}>
      {children ?? "Sin conexión: estás viendo la última copia guardada."}
    </Notice>
  );
}
