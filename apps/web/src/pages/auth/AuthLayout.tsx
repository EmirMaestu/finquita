import { ROLE_LABEL, type Role } from "@mostrador/shared";
import { ChartNoAxesColumn, type LucideIcon, Package, ShoppingCart, WifiOff } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { Avatar } from "../../ui/Avatar";
import { BrandMark } from "../../ui/BrandMark";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Cover } from "../../ui/Overlay";

const FACTS: [LucideIcon, string][] = [
  [ShoppingCart, "Vendé con la pistola lectora o la cámara del celular"],
  [Package, "El stock y la caja se actualizan con cada venta"],
  [WifiOff, "Sin internet se sigue vendiendo"],
  [ChartNoAxesColumn, "Los números del día, en la Mac o en el iPhone"],
];

/**
 * Pantalla para entrar: en la compu, el panel de la marca a la izquierda y el formulario a la
 * derecha; en el celular, solo el formulario. `cover` la pone encima de la app (bloqueo).
 */
export function AuthLayout({
  title,
  detail,
  mark = <BrandMark size="lg" />,
  cover,
  onSubmit,
  children,
}: {
  title: string;
  detail?: ReactNode;
  mark?: ReactNode;
  cover?: boolean;
  onSubmit?: (e: FormEvent) => void;
  children: ReactNode;
}) {
  const Box = onSubmit ? "form" : "div";
  const body = (
    <div className="pui-auth">
      <aside className="pui-auth__brand">
        <span className="pui-brand p-0">
          <BrandMark tone="lime" />
          Mostrador
        </span>
        <p className="pui-display max-w-[11ch] text-balance">Tu almacén, en orden</p>
        <ul className="m-0 grid list-none gap-3 p-0">
          {FACTS.map(([Icon, text]) => (
            <li key={text} className="flex items-center gap-3">
              <Icon aria-hidden className="size-5 shrink-0 text-primario" />
              <span className="pui-text pui-muted">{text}</span>
            </li>
          ))}
        </ul>
      </aside>
      <main className="pui-auth__main">
        <Box className="pui-auth__form" onSubmit={onSubmit}>
          <div className="grid justify-items-start gap-3">
            {mark}
            <h1 className="pui-title pui-title--screen">{title}</h1>
            {detail && <p className="pui-text pui-muted">{detail}</p>}
          </div>
          {children}
        </Box>
      </main>
    </div>
  );
  return cover ? <Cover label={title}>{body}</Cover> : body;
}

export function AuthError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <Notice tone="error" role="alert">
      {children}
    </Notice>
  );
}

export type PersonOption = { id: string; name: string; role: Role; disabled?: string };

/** Quién va a entrar: una fila por persona, grande para tocarla parado en el mostrador. */
export function PeopleList({
  people,
  onPick,
}: {
  people: PersonOption[];
  onPick: (p: PersonOption) => void;
}) {
  return (
    <List card label="Personas">
      {people.map((p) => (
        <Row
          key={p.id}
          leading={<Avatar name={p.name} size="lg" />}
          title={p.name}
          detail={p.disabled ?? ROLE_LABEL[p.role]}
          disabled={Boolean(p.disabled)}
          onClick={() => onPick(p)}
          chevron={!p.disabled}
        />
      ))}
    </List>
  );
}
