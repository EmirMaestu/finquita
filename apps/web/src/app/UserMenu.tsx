import { ChevronsUpDown, LogOut, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { credentials } from "../data/api";
import { Avatar } from "../ui/Avatar";
import { cx } from "../ui/cx";
import { ThemePicker } from "../ui/ThemePicker";
import { lockScreen } from "./lock";
import { usePinEnabled, useSignOut } from "./session";
import { useShell } from "./shell";

/**
 * Quién está adentro: cambio rápido de usuario (en dispositivos habilitados), aspecto y salir.
 * `row` es la fila al pie de la barra lateral; suelto, el círculo de la barra de arriba, o el del
 * pie de la barra angosta (`up`: el menú se abre hacia arriba y a la derecha).
 */
export function UserMenu({ row, up }: { row?: boolean; up?: boolean }) {
  const shell = useShell();
  const signOut = useSignOut();
  const pinOn = usePinEnabled();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    // Esc también lo cierra, como los demás menús.
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("mousedown", h);
      window.removeEventListener("keydown", k);
    };
  }, [open]);
  // Con el PIN apagado se cambia de usuario con contraseña en cualquier dispositivo.
  const hasDevice = Boolean(credentials.get().deviceToken) || !pinOn;
  const name = shell.user?.name ?? "";
  return (
    <div ref={ref} className={cx("relative", row && "w-full")}>
      <button
        type="button"
        aria-label={`Usuario: ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={row ? "pui-account" : "pui-iconbtn"}
      >
        <Avatar name={name} size={row ? "md" : "sm"} />
        {row && (
          <>
            <span className="pui-account__body">
              <span className="pui-account__name">{name}</span>
              <span className="pui-account__sub">Cuenta y aspecto</span>
            </span>
            <ChevronsUpDown aria-hidden className="pui-side__wide" />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className={cx(
            "pui-menu pui-menu--anchored w-72",
            row || up ? "pui-menu--up left-0" : "pui-menu--end",
          )}
        >
          <div className="pui-menu__label truncate">{name}</div>
          <div className="px-2 pt-1 pb-3">
            <ThemePicker fill />
          </div>
          <div className="pui-menu__sep" />
          {hasDevice && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                lockScreen.open("switch");
              }}
              className="pui-option"
            >
              <Users aria-hidden /> Cambiar de usuario
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            className="pui-option"
          >
            <LogOut aria-hidden /> Salir
          </button>
        </div>
      )}
    </div>
  );
}
