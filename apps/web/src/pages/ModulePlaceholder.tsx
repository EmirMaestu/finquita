import { useLocation } from "react-router";
import { moduleForPath } from "../app/modules";
import { Page } from "../ui/Page";

/** Pantalla provisoria de un módulo que todavía no se construyó. */
export function ModulePlaceholder() {
  const { pathname } = useLocation();
  const mod = moduleForPath(pathname);
  return (
    <Page>
      <h2 className="m-0 text-2xl font-semibold tracking-[-.01em]">{mod?.label}</h2>
      <div className="flex h-32 items-center justify-center rounded-card border border-dashed border-borde text-sm text-texto-suave">
        Esta pantalla está en construcción.
      </div>
    </Page>
  );
}
