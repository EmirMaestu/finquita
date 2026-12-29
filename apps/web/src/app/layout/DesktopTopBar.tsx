import { Search } from "lucide-react";
import { ConnectionChip, RegisterChip } from "../../ui/StatusChips";
import { globalSearch } from "../GlobalSearch";
import { useShell } from "../shell";
import { AlertsButton } from "./AlertsButton";

/** En la Mac se dice ⌘; en el resto, Ctrl. */
const SHORTCUT =
  typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌘ K" : "Ctrl K";

export function DesktopTopBar() {
  const shell = useShell();
  return (
    <header
      data-print-hide
      className="flex h-18 shrink-0 items-center gap-3 border-b border-borde bg-fondo px-10"
    >
      <button
        type="button"
        onClick={() => globalSearch.open()}
        className="flex h-11 max-w-[440px] flex-1 items-center gap-2.5 rounded-full bg-neutro pr-3 pl-4 text-texto-suave transition-colors hover:bg-neutro-fuerte"
      >
        <Search size={18} aria-hidden />
        <span className="flex-1 truncate text-left">Buscar productos, clientes o acciones</span>
        <kbd aria-hidden className="pui-kbd bg-superficie">
          {SHORTCUT}
        </kbd>
      </button>
      <div className="flex-1" />
      <ConnectionChip connection={shell.connection} />
      <RegisterChip register={shell.register} />
      <AlertsButton />
    </header>
  );
}
