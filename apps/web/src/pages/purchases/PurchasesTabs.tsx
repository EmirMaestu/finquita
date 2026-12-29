import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useCan } from "../../app/session";
import { PageHeader } from "../../ui/Page";
import { NavTabs } from "../../ui/Segmented";

/** Pestañas del módulo Compras: solo las que el rol puede abrir. La lista de precios del
 *  proveedor se usa poco: se abre desde Proveedores, no tiene pestaña. */
export function usePurchasesTabs(): [string, string][] {
  const orders = useCan("build_orders");
  const costs = useCan("view_costs");
  const receive = useCan("count_receive");
  return [
    ...(orders ? ([["/compras/sugerido", "Sugerido"]] as [string, string][]) : []),
    ...(orders ? ([["/compras/pedidos", "Pedidos"]] as [string, string][]) : []),
    ...(orders ? ([["/compras/proveedores", "Proveedores"]] as [string, string][]) : []),
    ...(receive ? ([["/compras/recepcion", "Recepción"]] as [string, string][]) : []),
    ...(costs ? ([["/compras/facturas", "Facturas y pagos"]] as [string, string][]) : []),
  ];
}

/** /compras: a Pedidos para quien arma pedidos; a Recepción para el repositor. */
export function PurchasesHome() {
  const tabs = usePurchasesTabs();
  return <Navigate to={tabs[0]?.[0] ?? "/compras/recepcion"} replace />;
}

/** Encabezado del módulo Compras: título, acción y pestañas. */
export function PurchasesHeader({ actions }: { actions?: ReactNode }) {
  const tabs = usePurchasesTabs();
  return (
    <>
      <PageHeader root title="Compras" actions={actions} />
      {tabs.length > 1 && (
        <NavTabs label="Compras" items={tabs.map(([to, label]) => ({ to, label }))} />
      )}
    </>
  );
}
