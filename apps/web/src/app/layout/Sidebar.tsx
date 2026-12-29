import { PanelLeft } from "lucide-react";
import { NavLink } from "react-router";
import { BrandMark } from "../../ui/BrandMark";
import { IconButton } from "../../ui/Button";
import { GROUPS, MODULES } from "../modules";
import { isVisible, useShell } from "../shell";
import { UserMenu } from "../UserMenu";

/** Barra lateral de compu: el negocio arriba, los módulos en tres grupos y la cuenta al pie. */
export function Sidebar({ onToggle }: { onToggle: () => void }) {
  const shell = useShell();
  return (
    <aside className="pui-side overflow-visible" data-print-hide>
      <div className="flex items-center gap-1">
        <div className="pui-brand min-w-0 flex-1 text-base">
          <BrandMark />
          <span className="truncate">{shell.businessName}</span>
        </div>
        <IconButton label="Achicar el menú" size="sm" onClick={onToggle}>
          <PanelLeft aria-hidden />
        </IconButton>
      </div>
      <nav aria-label="Módulos" className="pui-side__scroll">
        {GROUPS.map((group) => {
          const items = MODULES.filter((m) => m.group === group && isVisible(shell, m.id));
          if (!items.length) return null;
          return (
            <div key={group}>
              <div className="pui-nav__label">{group}</div>
              <div className="pui-nav">
                {items.map((m) => (
                  <NavLink key={m.id} to={m.path} className="pui-navitem">
                    <m.icon aria-hidden />
                    <span className="pui-navitem__label">{m.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="pui-side__foot">
        <UserMenu row />
      </div>
    </aside>
  );
}
