import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type ButtonSize, type ButtonVariant, buttonClass } from "./Button";
import { cx } from "./cx";

export type MenuItem = {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  hidden?: boolean;
  /** Borra o anula: en rojo. */
  danger?: boolean;
};

/** Menú desplegable ("Más acciones"). */
export function Menu({
  label,
  items,
  className,
  align = "right",
  up = false,
  variant = "neutral",
  size = "md",
}: {
  label: string;
  items: MenuItem[];
  className?: string;
  align?: "left" | "right";
  /** Abre hacia arriba (para un menú al pie de la pantalla). */
  up?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("mousedown", h);
      window.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={ref} className={cx("relative", className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={buttonClass({ variant, size })}
      >
        {label}
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className={cx(
            "pui-menu pui-menu--anchored w-max",
            align === "right" && "pui-menu--end",
            up && "pui-menu--up",
          )}
        >
          {items
            .filter((i) => !i.hidden)
            .map((i) => (
              <button
                key={i.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  i.onSelect();
                }}
                className={cx("pui-option", i.danger && "pui-option--danger")}
              >
                {i.icon}
                {i.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
