import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./Button";

type Props = {
  /** El service worker tiene una versión nueva esperando. */
  needRefresh: boolean;
  /** Hay una venta en curso: no se muestra nada ni se recarga. */
  saleInProgress: boolean;
  onUpdate: () => void;
};

/**
 * Aviso "Hay una versión nueva". Nunca interrumpe una venta: mientras hay una en curso
 * queda oculto, y si se pidió actualizar, se aplica recién cuando la venta termina.
 */
export function UpdateBanner({ needRefresh, saleInProgress, onUpdate }: Props) {
  const [requested, setRequested] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (requested && needRefresh && !saleInProgress) onUpdate();
  }, [requested, needRefresh, saleInProgress, onUpdate]);

  if (!needRefresh || dismissed || saleInProgress || requested) return null;

  return (
    <div
      role="status"
      className="fixed right-4 bottom-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+12px)] left-4 z-40 flex items-center gap-3 rounded-card bg-superficie py-3 pr-3 pl-4 shadow-flota sm:left-auto sm:w-[400px] lg:bottom-6"
    >
      <RefreshCw size={20} aria-hidden className="shrink-0 text-info" />
      <div className="flex-1 text-sm">
        <div className="font-semibold">Hay una versión nueva</div>
        <div className="text-[13px] text-texto-suave">Se instala en un segundo.</div>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
        Después
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setRequested(true)}>
        Actualizar
      </Button>
    </div>
  );
}
