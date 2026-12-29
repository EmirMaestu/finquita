import { formatMoney } from "@mostrador/shared";
import { ScanBarcode, Search } from "lucide-react";
import { forwardRef } from "react";
import type { LocalProduct } from "../../data/types";
import { Chip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { Key } from "../../ui/Key";

type Props = {
  value: string;
  onChange: (v: string) => void;
  results: LocalProduct[];
  active: number;
  onPick: (p: LocalProduct) => void;
  multiplier: number | null;
  onCamera?: () => void;
};

/** Buscador de Vender: la pistola escanea sin tocarlo; por nombre muestra resultados. */
export const SearchBox = forwardRef<HTMLInputElement, Props>(function SearchBox(
  { value, onChange, results, active, onPick, multiplier, onCamera },
  ref,
) {
  return (
    <div className="pui-combo min-w-0 lg:flex-1">
      <div className="flex items-center gap-2">
        <div className="pui-search flex-1">
          {/* Con la cámara al lado, la lupa: dos íconos de escanear juntos confundían. */}
          {onCamera ? <Search aria-hidden /> : <ScanBarcode aria-hidden />}
          <input
            ref={ref}
            aria-label="Escaneá o buscá por nombre"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            // En el celular el botón de al lado ya dice "escanear" (diseño 02: "Buscar producto").
            placeholder={onCamera ? "Buscar producto" : "Escaneá o buscá por nombre"}
            autoComplete="off"
            enterKeyHint="search"
            className="pui-input pr-20"
          />
          <span className="pui-search__end right-3">
            {multiplier && <Chip tone="acento">× {multiplier}</Chip>}
            {!onCamera && <Key>F2</Key>}
          </span>
        </div>
        {onCamera && (
          <button
            type="button"
            aria-label="Escanear con la cámara"
            onClick={onCamera}
            className="pui-iconbtn pui-iconbtn--lg bg-marca-suave text-sobre-marca-suave"
          >
            <ScanBarcode aria-hidden />
          </button>
        )}
      </div>
      {results.length > 0 && (
        <ul
          aria-label="Resultados"
          className="pui-menu pui-menu--anchored max-h-[min(28rem,60dvh)] w-full max-w-none list-none"
        >
          {results.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(p)}
                aria-current={i === active || undefined}
                className={cx("pui-option", i === active && "bg-marca-suave")}
              >
                <span className="pui-option__body truncate font-medium">{p.name}</span>
                <span className="tnum font-semibold">
                  {formatMoney(p.priceCents)}
                  {p.saleUnit === "kg" ? " / kg" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
