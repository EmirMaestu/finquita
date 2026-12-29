import { ArrowLeft, Pause } from "lucide-react";
import { useNavigate } from "react-router";
import { useHeldSales } from "../../sell/store";
import { BrandMark } from "../../ui/BrandMark";
import { buttonClass } from "../../ui/Button";
import { ConnectionChip, RegisterChip, registerLabel } from "../../ui/StatusChips";
import { useMe } from "../session";
import { useShell } from "../shell";
import { UserMenu } from "../UserMenu";

/** Barra del modo mostrador: negocio · Vender, caja, conexión, ventas en espera y usuario. */
export function CounterTopBar() {
  const shell = useShell();
  const held = useHeldSales();
  const navigate = useNavigate();
  // El cajero no tiene Inicio (lo manda a Vender): su salida del mostrador es Caja.
  const cashier = useMe()?.member.role === "cashier";
  return (
    <header
      data-print-hide
      className="flex h-16 shrink-0 items-center gap-3 border-b border-borde bg-fondo pr-4 pl-3"
    >
      <h1 className="sr-only">Vender</h1>
      <button
        type="button"
        onClick={() => navigate(cashier ? "/caja" : "/inicio")}
        className="group flex h-12 items-center gap-2.5 rounded-full py-1 pr-4 pl-2 transition-colors hover:bg-paso"
        aria-label={cashier ? "Ir a Caja" : "Ir a Inicio"}
        title={cashier ? "Ir a Caja" : "Ir a Inicio"}
      >
        <ArrowLeft size={20} aria-hidden className="text-marca" />
        <BrandMark size="sm" />
        <span className="font-semibold">{shell.businessName}</span>
        <span className="text-texto-suave">· Vender</span>
      </button>
      <div className="flex-1" />
      <ConnectionChip connection={shell.connection} />
      <button
        type="button"
        onClick={() => navigate("/caja")}
        aria-label={`${registerLabel(shell.register)} · ir a Caja`}
        title="Ir a Caja"
        className="rounded-full transition-opacity hover:opacity-80"
      >
        <RegisterChip register={shell.register} />
      </button>
      {/* Abre las ventas en espera, como F6 (antes parecía un botón y no hacía nada). */}
      <button
        type="button"
        onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "F6" }))}
        className={buttonClass({ variant: "neutral", size: "sm" })}
      >
        <Pause aria-hidden />
        En espera
        <span className="pui-count">{held.length}</span>
      </button>
      <UserMenu />
    </header>
  );
}
