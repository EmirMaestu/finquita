import { NavLink } from "react-router";
import { BOTTOM_BAR, MODULES, MORE_ITEM } from "../modules";
import { isVisible, useShell } from "../shell";

/** Barra inferior del celular: cinco lugares. Vender no aparece si el rol no vende. */
export function BottomBar() {
  const shell = useShell();
  const items = BOTTOM_BAR.filter((id) => isVisible(shell, id))
    .map((id) => MODULES.find((m) => m.id === id))
    .filter((m) => m !== undefined)
    .map((m) => ({ label: m.label, path: m.path, icon: m.icon }));
  items.push(MORE_ITEM);
  return (
    <nav data-print-hide aria-label="Módulos" className="pui-tabbar">
      {items.map((it) => (
        <NavLink key={it.path} to={it.path} className="pui-tab">
          <span className="pui-tab__icon">
            <it.icon aria-hidden />
          </span>
          <span className="pui-tab__label">{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
