import { ScanBarcode, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { scanRouter } from "../../scan/GlobalScan";
import { IconButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { connectionLabel, registerLabel } from "../../ui/StatusChips";
import { globalSearch } from "../GlobalSearch";
import { useCan } from "../session";
import { useShell } from "../shell";
import { AlertsButton } from "./AlertsButton";

/** Barra del celular: dónde estoy, cómo está la caja (o la conexión) y tres acciones. */
export function MobileTopBar({ title }: { title: string }) {
  const shell = useShell();
  const hasShift = useCan("shift");
  const { connection, register } = shell;
  const showConnection =
    !connection.online || connection.pending > 0 || Boolean(connection.justSynced);
  // La línea aparece recién cuando algo pasa por debajo de la barra.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 4);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);
  return (
    <header data-print-hide data-scrolled={scrolled} className="pui-topbar shrink-0 lg:flex">
      <div className="min-w-0 flex-1 pl-2">
        <h1 className="m-0 truncate text-xl leading-6 font-semibold tracking-tight">{title}</h1>
        {showConnection ? (
          <output
            aria-label={connectionLabel(connection)}
            className={cx(
              "flex items-center gap-1.5 truncate text-xs font-semibold",
              !connection.online
                ? "text-alerta"
                : connection.pending > 0
                  ? "text-info"
                  : "text-exito",
            )}
          >
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
            <span className="truncate">{connectionLabel(connection)}</span>
          </output>
        ) : hasShift ? (
          <span className="flex items-center gap-1.5 text-xs text-texto-suave">
            <span
              aria-hidden
              className={cx(
                "size-1.5 rounded-full",
                register?.open ? "bg-exito" : "bg-texto-apagado",
              )}
            />
            {registerLabel(register, true)}
          </span>
        ) : null}
      </div>
      <div className="pui-topbar__end">
        <IconButton label="Buscar en todo" onClick={() => globalSearch.open()}>
          <Search aria-hidden />
        </IconButton>
        <AlertsButton />
        <IconButton
          label="Escanear un código con la cámara"
          onClick={() => scanRouter.openCamera()}
        >
          <ScanBarcode aria-hidden />
        </IconButton>
      </div>
    </header>
  );
}
