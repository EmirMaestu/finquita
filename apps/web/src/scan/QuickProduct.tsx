import { formatMoney, formatQty } from "@mostrador/shared";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useCan } from "../app/session";
import { localStock } from "../data/catalog";
import type { LocalProduct } from "../data/types";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Sheet } from "../ui/Sheet";

/** Ficha rápida al escanear desde fuera de Vender: precio, stock y Vender, Ajustar, Agregar al pedido. */
export function QuickProduct({ product, onClose }: { product: LocalProduct; onClose: () => void }) {
  const navigate = useNavigate();
  const canSell = useCan("sell");
  const canAdjust = useCan("adjust_stock");
  const canOrder = useCan("build_orders");
  const [stock, setStock] = useState<number | null>(null);
  useEffect(() => {
    void localStock(product).then(setStock);
  }, [product]);
  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={product.name}
      footer={
        <div className="flex w-full flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            {canAdjust && (
              <Button variant="outline" onClick={() => go(`/productos/${product.id}?ajustar=1`)}>
                Ajustar stock
              </Button>
            )}
            <Button
              variant="outline"
              className={canAdjust ? undefined : "col-span-2"}
              onClick={() => go(`/productos/${product.id}`)}
            >
              Ver ficha
            </Button>
            {canOrder && (
              <Button
                variant="outline"
                className="col-span-2"
                onClick={() => go(`/compras/sugerido?ids=${product.id}`)}
              >
                Sumar al pedido
              </Button>
            )}
          </div>
          {canSell && (
            <Button size="lg" onClick={() => go(`/vender?agregar=${product.id}`)}>
              Vender
            </Button>
          )}
        </div>
      }
    >
      <dl className="m-0 flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-texto-suave">Precio{product.saleUnit === "kg" ? " por kg" : ""}</dt>
          <dd className="tnum m-0 text-3xl font-semibold tracking-tight">
            {formatMoney(product.priceCents)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-texto-suave">Stock</dt>
          <dd
            className={cx(
              "tnum m-0 text-lg font-semibold",
              stock !== null && stock <= 0 && "text-peligro",
            )}
          >
            {stock === null ? "…" : formatQty(stock, product.saleUnit === "unit" ? "unit" : "kg")}
            {/* Un estado nunca va solo con color. */}
            {stock !== null && stock < 0 ? " · negativo" : stock === 0 ? " · sin stock" : ""}
          </dd>
        </div>
      </dl>
    </Sheet>
  );
}
