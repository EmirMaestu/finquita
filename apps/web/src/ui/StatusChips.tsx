import { CloudUpload, Wifi, WifiOff } from "lucide-react";
import type { ShellState } from "../app/shell";
import { cx } from "./cx";

export function connectionLabel(c: ShellState["connection"]): string {
  const ventas = c.pending === 1 ? "1 venta" : `${c.pending} ventas`;
  if (!c.online) return c.pending > 0 ? `Sin conexión · ${ventas} por sincronizar` : "Sin conexión";
  if (c.pending > 0) return `Sincronizando · ${ventas}`;
  return c.justSynced ? "Todo sincronizado" : "En línea";
}

export function ConnectionChip({ connection }: { connection: ShellState["connection"] }) {
  // Con internet y todo subido no hay nada que avisar: el chip solo aparece cuando importa.
  if (connection.online && connection.pending === 0 && !connection.justSynced) return null;
  const Icon = !connection.online ? WifiOff : connection.pending > 0 ? CloudUpload : Wifi;
  const tone = !connection.online
    ? "pui-badge--warn"
    : connection.pending > 0
      ? "pui-badge--info"
      : "pui-badge--ok";
  const label = connectionLabel(connection);
  return (
    <output aria-label={label} className={cx("pui-badge min-h-8 px-3", tone)}>
      <Icon aria-hidden />
      {label}
    </output>
  );
}

export function registerLabel(r: ShellState["register"], short = false): string {
  if (!r?.open) return "Caja cerrada";
  if (short || !r.cashier) return "Caja abierta";
  return `Caja abierta · ${r.cashier}${r.since ? ` · desde ${r.since}` : ""}`;
}

export function RegisterChip({
  register,
  short = false,
}: {
  register: ShellState["register"];
  short?: boolean;
}) {
  const open = register?.open ?? false;
  return (
    <span className={cx("pui-badge pui-badge--dot min-h-8 px-3", open && "pui-badge--ok")}>
      {registerLabel(register, short)}
    </span>
  );
}
