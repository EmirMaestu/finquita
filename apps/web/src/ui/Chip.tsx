import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Clock,
  Info,
  Lock,
  type LucideIcon,
  Pencil,
  ShieldAlert,
  Tag,
  TrendingDown,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "ok" | "alerta" | "peligro" | "info" | "neutro" | "acento" | "marca";

const TONE: Record<Tone, string> = {
  ok: "pui-badge--ok",
  alerta: "pui-badge--warn",
  peligro: "pui-badge--danger",
  info: "pui-badge--info",
  neutro: "",
  acento: "pui-badge--accent",
  marca: "bg-marca-suave text-sobre-marca-suave",
};

/** Ícono de cada tono cuando el chip no trae uno propio (§ Accesibilidad: ícono y palabra). */
const TONE_ICON: Partial<Record<Tone, LucideIcon>> = {
  ok: Check,
  alerta: TriangleAlert,
  peligro: CircleAlert,
  info: Info,
};

/** Chip de estado: siempre ícono y palabra, nunca solo color. */
export function Chip({
  tone = "neutro",
  icon: Icon,
  children,
  className,
  size = "sm",
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
  size?: "sm" | "md";
}) {
  const Shown = Icon ?? TONE_ICON[tone];
  return (
    <span className={cx("pui-badge", TONE[tone], size === "md" && "min-h-8 px-3", className)}>
      {Shown && <Shown aria-hidden />}
      <span className="truncate">{children}</span>
    </span>
  );
}

export const CHIP_ICONS = {
  ok: Check,
  low: TriangleAlert,
  out: CircleAlert,
  negative: CircleAlert,
  expiry: Clock,
  losing: TrendingDown,
  review: Tag,
  noCost: CircleHelp,
  adult: ShieldAlert,
  fixed: Lock,
  complete: Pencil,
} satisfies Record<string, LucideIcon>;

/** Chip de filtro: píldora que se prende y se apaga. */
export function FilterChip({
  active,
  onClick,
  children,
  count,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  count?: number;
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className="pui-chip">
      {children}
      {count !== undefined && <span className="tabular-nums opacity-75">{count}</span>}
    </button>
  );
}

/** Filtro con varias opciones que no entran como chips: se ve como uno y abre la lista del sistema. */
export function ChipSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** Lo que dice cuando no hay ninguna elegida ("Más filtros"). */
  label: string;
  value: T | null;
  options: { id: T; label: string }[];
  onChange: (id: T | null) => void;
}) {
  const on = options.find((o) => o.id === value);
  return (
    <span
      data-state={on ? "on" : undefined}
      className="pui-chip relative has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-marca"
    >
      <span aria-hidden>{on?.label ?? label}</span>
      <ChevronDown aria-hidden />
      <select
        aria-label={label}
        value={on?.id ?? ""}
        onChange={(e) => onChange((e.target.value || null) as T | null)}
        className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
      >
        <option value="">{on ? "Quitar este filtro" : "Elegí un filtro"}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
