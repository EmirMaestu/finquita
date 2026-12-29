import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cx } from "./cx";
import { useWide } from "./useMedia";

/** Lista y detalle lado a lado en la compu; en el celular se ve uno por vez. */
export function SplitView({
  open,
  list,
  detail,
  columns = "xl:grid-cols-[minmax(0,1fr)_420px]",
}: {
  open: boolean;
  list: ReactNode;
  detail: ReactNode;
  /** Las dos columnas cuando hay detalle (clase entera, para que Tailwind la vea). */
  columns?: string;
}) {
  const wide = useWide();
  return (
    <div className={cx("grid grid-cols-[minmax(0,1fr)] items-start gap-5", open && columns)}>
      <div className={cx("flex min-w-0 flex-col gap-5", open && !wide && "hidden")}>{list}</div>
      {open && detail}
    </div>
  );
}

/** Ficha al lado de una lista. En el celular va sola, con el botón para volver a la lista. */
export function DetailPanel({
  label,
  backLabel,
  onBack,
  pinned,
  children,
}: {
  label: string;
  backLabel: string;
  onBack: () => void;
  /** En la compu entra entera en la pantalla: lo del medio se desliza y el pie queda a la vista. */
  pinned?: boolean;
  children: ReactNode;
}) {
  const wide = useWide();
  if (!wide)
    return (
      <aside aria-label={label} className="flex min-w-0 flex-col gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 self-start"
          icon={<ChevronLeft aria-hidden />}
          onClick={onBack}
        >
          {backLabel}
        </Button>
        {children}
      </aside>
    );
  return (
    <aside
      aria-label={label}
      className={cx(
        "pui-card sticky top-6 min-w-0",
        pinned && "flex max-h-[calc(100dvh-3rem)] flex-col overflow-hidden",
      )}
    >
      {children}
    </aside>
  );
}
