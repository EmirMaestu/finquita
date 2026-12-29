import type { LucideIcon } from "lucide-react";
import { cx } from "./cx";

const SIZE = { sm: "pui-avatar--sm", md: "", lg: "pui-avatar--lg", xl: "pui-avatar--xl" } as const;

/** Inicial de una persona, un cliente o un proveedor, en un círculo. */
export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span className={cx("pui-avatar", SIZE[size], className)}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

const BUBBLE = {
  neutro: "pui-avatar--fog",
  marca: "",
  ok: "bg-exito-suave text-exito",
  alerta: "bg-alerta-suave text-alerta",
  peligro: "bg-peligro-suave text-sobre-peligro-suave",
  info: "bg-info-suave text-info",
} as const;

export type BubbleTone = keyof typeof BUBBLE;

/** Ícono en un círculo, a la izquierda de una fila. */
export function IconBubble({
  icon: Icon,
  tone = "marca",
  size = "md",
  className,
}: {
  icon: LucideIcon;
  tone?: BubbleTone;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span aria-hidden className={cx("pui-avatar", SIZE[size], BUBBLE[tone], className)}>
      <Icon />
    </span>
  );
}
