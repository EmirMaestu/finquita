import { formatMoney, formatTime, MAX_CENTS, parseMoney } from "@mostrador/shared";
import { Pause } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import type { LocalProduct } from "../../data/types";
import type { HeldSale } from "../../sell/store";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Key } from "../../ui/Key";
import { List, Row } from "../../ui/List";
import { Sheet } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { QuickCreateForm } from "../products/QuickCreate";

/** F3: producto varios a precio libre. */
export function MiscDialog({
  onAdd,
  onClose,
}: {
  onAdd: (amountCents: number, description: string) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const cents = parseMoney(amount);
  const tooBig = cents !== null && cents > MAX_CENTS;
  const descLong = desc.length > 200;
  const valid = cents !== null && cents > 0 && !tooBig && !descLong;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) onAdd(cents, desc);
  };
  return (
    <Sheet open onClose={onClose} title="Producto varios">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          label="Monto"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="1500"
          hint={
            cents !== null && cents > 0 && !tooBig
              ? formatMoney(cents)
              : "Para lo que no está cargado."
          }
          error={
            tooBig
              ? `No puede pasar de ${formatMoney(MAX_CENTS)}.`
              : amount.trim() && cents !== null && cents <= 0
                ? "Poné un monto mayor que $ 0."
                : undefined
          }
        />
        <TextField
          label="Descripción"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="Opcional"
          error={descLong ? "Descripción: como mucho 200 caracteres." : undefined}
        />
        <Button type="submit" size="lg" disabled={!valid}>
          Agregar <Key>Enter</Key>
        </Button>
      </form>
    </Sheet>
  );
}

/** Código desconocido: crear producto rápido o vender como varios. */
export function UnknownCodeDialog({
  code,
  onCreated,
  onMisc,
  onClose,
}: {
  code: string;
  onCreated: (p: LocalProduct) => void;
  onMisc: () => void;
  onClose: () => void;
}) {
  // El botón promete F3: con la hoja abierta los atajos de Vender están apagados, así que se escucha acá.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F3") {
        e.preventDefault();
        e.stopPropagation();
        onMisc();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onMisc]);
  return (
    <Sheet open onClose={onClose} title={`El código ${code} no está cargado`}>
      <div className="flex flex-col gap-4">
        <p className="pui-text text-texto-suave">
          Cargalo en diez segundos y seguí la venta. Después completás costo y proveedor.
        </p>
        <QuickCreateForm
          code={code}
          submitLabel="Crear y sumar a la venta"
          onCreated={onCreated}
          withStock
        />
        <Button variant="ghost" onClick={onMisc}>
          Vender como varios <Key>F3</Key>
        </Button>
      </div>
    </Sheet>
  );
}

/** F6: ventas en espera, con hora y total. */
export function HeldSalesSheet({
  list,
  onTake,
  onHoldCurrent,
  canHold,
  onClose,
}: {
  list: (HeldSale & { totalCents: number })[];
  onTake: (id: string) => void;
  onHoldCurrent: () => void;
  canHold: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      open
      onClose={onClose}
      title="Ventas en espera"
      footer={
        canHold ? (
          <Button onClick={onHoldCurrent} data-autofocus>
            Poner en espera la venta actual
          </Button>
        ) : undefined
      }
    >
      {list.length === 0 ? (
        <EmptyState
          small
          icon={<Pause />}
          title="No hay ventas esperando"
          body="Si alguien vuelve a buscar algo, dejá su venta en espera y atendé al siguiente."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="pui-text text-texto-suave">
            Se guardan en este dispositivo hasta cerrar el turno.
            {canHold ? " Al recuperar una, la que tenés ahora queda en espera." : ""}
          </p>
          <List card label="En espera">
            {list.map((h) => (
              <Row
                key={h.id}
                title={h.label}
                detail={formatTime(new Date(h.at))}
                trailing={formatMoney(h.totalCents)}
                trailingDetail={<span className="font-semibold text-marca">Recuperar</span>}
                onClick={() => onTake(h.id)}
              />
            ))}
          </List>
        </div>
      )}
    </Sheet>
  );
}

export const SHORTCUTS: [string, string][] = [
  ["F2", "Buscar producto por nombre"],
  ["F3", "Producto varios, a precio libre"],
  ["F4", "Descuento"],
  ["F5", "Asignar cliente o fiado"],
  ["F6", "Poner en espera o recuperar una venta"],
  ["F7", "Consultar precio, sin tocar la venta"],
  ["F9", "Retiro o gasto de caja"],
  ["F10", "Abrir el cajón"],
  ["F12", "Cobrar (también Ctrl + Enter, o Enter dos veces con el buscador vacío)"],
  ["*", 'Multiplicar: "3 *" y escanear agrega tres; "* 3" y Enter deja la línea elegida en 3'],
  ["F8", "Ir a Caja (abrir o cerrar el turno)"],
  ["+ −", "Sumar o restar uno al ítem elegido"],
  ["Supr", "Quitar el ítem elegido"],
  ["↑ ↓", "Elegir una línea de la venta"],
  ["Enter", "Agregar lo buscado o cerrar un aviso"],
  ["Ctrl 1 a 4", "En el cobro: $ 1.000, $ 2.000, $ 10.000 o $ 20.000 en efectivo"],
  ["Esc", "Cancelar o cerrar"],
];

/** Franja inferior del mostrador: los principales con su texto corto. */
export const SHORTCUTS_BAR: [string, string][] = [
  ["F2", "Buscar"],
  ["F3", "Varios"],
  ["F4", "Descuento"],
  ["F5", "Cliente"],
  ["F6", "Espera"],
  ["F7", "Precio"],
  ["F9", "Retiro"],
  ["F8", "Caja"],
  ["F10", "Cajón"],
  ["F12", "Cobrar"],
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Atajos de teclado">
      <ul className="m-0 list-none divide-y divide-borde p-0">
        {SHORTCUTS.map(([k, v]) => (
          <li key={k} className="flex items-center gap-4 py-2.5">
            <span className="w-20 shrink-0">
              <kbd className="pui-kbd h-7 px-2 text-xs">{k}</kbd>
            </span>
            <span>{v}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
