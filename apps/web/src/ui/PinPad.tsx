import { Lock } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { IconBubble } from "./Avatar";
import { Button } from "./Button";
import { cx } from "./cx";
import { NumPad } from "./NumPad";

const DOTS = ["d1", "d2", "d3", "d4", "d5", "d6"];

/**
 * Teclado de PIN con puntos. Manda el PIN al completar `length` dígitos
 * (o al apretar Enter con 4 a 6).
 */
export function PinPad({
  title,
  subtitle,
  badge,
  onSubmit,
  onCancel,
  cancelLabel = "Cancelar",
  error,
  busy,
  length = 4,
}: {
  title: string;
  subtitle?: string;
  /** Arriba del título, en vez del candado (la inicial de quien entra). */
  badge?: ReactNode;
  onSubmit: (pin: string) => void;
  onCancel?: () => void;
  cancelLabel?: string;
  error?: string | null;
  busy?: boolean;
  length?: number;
}) {
  const [pin, setPin] = useState("");
  useEffect(() => {
    if (error) setPin("");
  }, [error]);
  // El teclado físico es para el PIN: lo que tenía el foco (el buscador de Vender) lo suelta.
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);
  const onKey = useCallback(
    (k: string) => {
      if (busy) return;
      setPin((p) => {
        if (k === "back") return p.slice(0, -1);
        if (p.length >= 6) return p;
        const next = p + k;
        if (next.length === length) setTimeout(() => onSubmit(next), 0);
        return next;
      });
    },
    [busy, length, onSubmit],
  );
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Enter" && pin.length >= 4) onSubmit(pin);
      if (e.key === "Escape" && onCancel) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pin, onSubmit, onCancel]);
  return (
    <div
      className="mx-auto flex w-full max-w-[320px] flex-col gap-4"
      data-keypad
      data-keypad-global
    >
      <div className="flex flex-col items-center gap-1.5 text-center">
        {badge ?? <IconBubble icon={Lock} size="lg" />}
        <div className="pui-title mt-1.5">{title}</div>
        {subtitle && <div className="pui-text pui-text--sm pui-subtle">{subtitle}</div>}
      </div>
      <div
        key={error ?? "pin"}
        className={cx("pui-pin", error && !pin && "pui-pin--error")}
        role="img"
        aria-label={`${pin.length} dígitos`}
      >
        {DOTS.slice(0, Math.max(length, pin.length)).map((d, i) => (
          <i key={d} data-on={i < pin.length || undefined} />
        ))}
      </div>
      {error && (
        <div role="alert" className="text-center text-sm font-semibold text-peligro">
          {error}
        </div>
      )}
      <NumPad onKey={onKey} big />
      {onCancel && (
        <Button variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </Button>
      )}
    </div>
  );
}
