import { PanelLeft } from "lucide-react";
import { NavLink } from "react-router";
import { BrandMark } from "../../ui/BrandMark";
import { IconButton } from "../../ui/Button";
import { MODULES } from "../modules";
import { isVisible, useShell } from "../shell";
import { UserMenu } from "../UserMenu";

/** Nombre corto: en 88 px no entra "Clientes y fiado". */
const SHORT: Record<string, string> = { clientes: "Clientes" };

/** Barra angosta: tablet vertical y barra lateral achicada. Cada ícono con su palabra debajo. */
export function Rail({ onToggle }: { onToggle?: () => void }) {
  const shell = useShell();
  return (
    <aside
      className="pui-side overflow-visible flex w-22 shrink-0 items-center px-2"
      data-print-hide
    >
      {onToggle ? (
        <IconButton label="Agrandar el menú" onClick={onToggle}>
          <PanelLeft aria-hidden />
        </IconButton>
      ) : (
        <div className="py-1.5">
          <BrandMark />
        </div>
      )}
      <nav aria-label="Módulos" className="pui-side__scroll mx-0 w-full px-0">
        <div className="pui-nav">
          {MODULES.filter((m) => isVisible(shell, m.id)).map((m) => (
            <NavLink
              key={m.id}
              to={m.path}
              title={m.label}
              aria-label={m.label}
              className="pui-navitem min-h-15 flex-col justify-center gap-1 rounded-card px-1 text-xs leading-4 tracking-normal"
            >
              <m.icon aria-hidden />
              <span>{SHORT[m.id] ?? m.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
      <div className="pui-side__foot">
        <UserMenu up />
      </div>
    </aside>
  );
}
