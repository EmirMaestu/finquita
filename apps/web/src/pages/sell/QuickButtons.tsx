import { formatMoney } from "@mostrador/shared";
import type { LocalProduct } from "../../data/types";
import { cx } from "../../ui/cx";

/** Lo que no tiene código, a un toque: pan, fiambres, quesos, verdura, huevos sueltos. */
export function QuickButtons({
  products,
  onPick,
  row,
}: {
  products: LocalProduct[];
  onPick: (p: LocalProduct) => void;
  row?: boolean;
}) {
  if (!products.length) return null;
  return (
    <div
      className={cx(
        row
          ? "-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6"
          : "grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2",
      )}
    >
      {products.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onPick(p)}
          className={cx(
            "flex min-h-18 items-center gap-3 rounded-ui border-0 bg-neutro p-3 text-left text-texto transition-colors hover:bg-neutro-fuerte",
            row && "w-40 shrink-0",
          )}
        >
          {p.photoUrl && (
            <img src={p.photoUrl} alt="" className="size-11 shrink-0 rounded-ui object-cover" />
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 self-stretch">
            <span className="line-clamp-2 flex-1 text-sm leading-tight font-semibold">
              {p.name}
            </span>
            <span className="tnum text-sm text-texto-medio">
              {formatMoney(p.priceCents)}
              {p.saleUnit === "kg" ? " / kg" : ""}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
