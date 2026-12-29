import { Package } from "lucide-react";
import { cx } from "./cx";

/** Foto del producto o, si no tiene, un cuadro con la caja dibujada. */
export function ProductThumb({ src, className }: { src?: string | null; className?: string }) {
  if (src) return <img src={src} alt="" className={cx("rounded-ui object-cover", className)} />;
  return (
    <span
      aria-hidden
      className={cx(
        "grid shrink-0 place-items-center rounded-ui bg-neutro text-texto-suave",
        className,
      )}
    >
      <Package className="size-2/5" strokeWidth={1.75} />
    </span>
  );
}
