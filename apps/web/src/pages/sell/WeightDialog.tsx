import {
  cutLabel,
  formatKg,
  formatMoney,
  gramsForMoney,
  priceForWeight,
  typedGramsToKg,
  WEIGHT_SHORTCUTS,
} from "@mostrador/shared";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalProduct } from "../../data/types";
import { readScale } from "../../scan/scale";
import { Button, IconButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Key } from "../../ui/Key";
import { Notice } from "../../ui/Notice";
import { NumPad } from "../../ui/NumPad";
import { isFrontDialog, Overlay } from "../../ui/Overlay";
import { ProductThumb } from "../../ui/ProductThumb";
import { Segmented } from "../../ui/Segmented";

/** Gramos tipeados a kilos: "235" → 0,235 kg. */
export const gramsToKg = typedGramsToKg;

type Mode = "weight" | "money";

/**
 * Teclado de peso (no hay balanza etiquetadora): se tipea lo que marca la balanza
 * (235 = 0,235 kg), con atajos de 100 g, ¼ kg y ½ kg. Modo por plata: "$ 2.000 de queso"
 * → "Cortá 148 g", y se cobra el peso real.
 */
export function WeightDialog({
  product,
  onAdd,
  onClose,
  initialMode = "weight",
  scale,
}: {
  product: LocalProduct;
  onAdd: (kg: number) => void;
  onClose: () => void;
  initialMode?: Mode;
  /** Balanza conectada (Ajustes > Dispositivos): "Leer balanza" (F8). */
  scale?: { baudRate: number; command: string } | null;
}) {
  const [reading, setReading] = useState(false);
  const [scaleError, setScaleError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [grams, setGrams] = useState("");
  const [money, setMoney] = useState("");
  const [field, setField] = useState<"money" | "grams">(
    initialMode === "money" ? "money" : "grams",
  );
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  const kg = typedGramsToKg(grams);
  const moneyCents = Number(money || "0") * 100;
  const suggested = gramsForMoney(moneyCents, product.priceCents);

  const onKey = useCallback(
    (k: string) => {
      const edit = (t: string, max: number) =>
        k === "back" ? t.slice(0, -1) : k === "," ? t : (t + k).replace(/^0+/, "").slice(0, max);
      if (field === "money") setMoney((t) => edit(t, 7));
      else setGrams((t) => edit(t, 6));
    },
    [field],
  );

  const next = useCallback(() => {
    if (mode === "money" && field === "money") {
      if (!moneyCents) return;
      // Del pedido en plata a pesar: se propone lo que hay que cortar.
      setGrams(String(suggested));
      setField("grams");
      return;
    }
    if (kg > 0) onAdd(kg);
  }, [mode, field, moneyCents, suggested, kg, onAdd]);

  /** Trae el peso estable de la balanza y lo pone como si se hubiera tipeado. */
  const readFromScale = useCallback(async () => {
    if (!scale || reading) return;
    setReading(true);
    setScaleError(null);
    try {
      const kgRead = await readScale(scale);
      setGrams(String(Math.round(kgRead * 1000)));
      setField("grams");
    } catch (err) {
      setScaleError((err as Error).message);
    } finally {
      setReading(false);
    }
  }, [scale, reading]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!isFrontDialog(box.current)) return;
      if (e.key === "F8") {
        e.preventDefault();
        void readFromScale();
        return;
      }
      // P cambia a "Por plata" y K a "Por peso", sin tabular (ronda 3).
      const k = e.key.toLowerCase();
      if ((k === "p" || k === "k") && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const m = k === "p" ? "money" : "weight";
        setMode(m);
        setField(m === "money" ? "money" : "grams");
        return;
      }
      if (e.key === "Enter") {
        // Enter sobre un botón enfocado ("Por plata") lo activa: no agrega con el modo viejo.
        const el = document.activeElement;
        if (
          el instanceof HTMLButtonElement &&
          el.hasAttribute("aria-pressed") &&
          box.current?.contains(el)
        )
          return;
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [next, readFromScale]);

  const amount = priceForWeight(product.priceCents, kg);
  const boxClass = (on: boolean) =>
    cx(
      "flex w-full flex-col gap-1 rounded-ui border bg-superficie px-4 py-3 text-left",
      on ? "border-marca shadow-[inset_0_0_0_1px_var(--pui-ink)]" : "border-borde-fuerte",
    );
  return (
    <Overlay
      label={`Peso de ${product.name}`}
      size="lg"
      boxRef={box}
      tabIndex={-1}
      onEscape={onClose}
      data-keypad
    >
      <div className="pui-modal__head">
        <ProductThumb src={product.photoUrl} className="size-12" />
        <div className="min-w-0 flex-1">
          <h2 className="pui-modal__title">{product.name}</h2>
          <p className="pui-text pui-text--sm text-texto-suave">
            {formatMoney(product.priceCents)} el kilo
            {product.internalCode ? ` · código ${product.internalCode}` : ""}
          </p>
        </div>
        <IconButton label="Cerrar" tone="soft" onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </div>
      <div className="pui-modal__body grid content-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex flex-col gap-3">
          <Segmented
            fill
            label="Cómo lo pide"
            value={mode}
            options={[
              { id: "weight", label: "Por peso", hint: "K" },
              { id: "money", label: "Por plata", hint: "P" },
            ]}
            onChange={(m) => {
              setMode(m);
              setField(m === "money" ? "money" : "grams");
            }}
          />
          {mode === "money" && (
            <>
              <button
                type="button"
                onClick={() => setField("money")}
                className={boxClass(field === "money")}
              >
                <span className="text-sm text-texto-suave">Plata pedida</span>
                <output
                  className="tnum text-4xl leading-tight font-semibold tracking-tight"
                  aria-label="Plata pedida"
                >
                  {formatMoney(moneyCents)}
                </output>
              </button>
              <div className="flex flex-col gap-1 rounded-ui bg-marca-suave px-4 py-3 text-sobre-marca-suave">
                <span className="text-sm font-semibold">Para el fiambrero</span>
                <output
                  className="tnum text-4xl leading-tight font-semibold tracking-tight"
                  aria-label="Para cortar"
                >
                  {moneyCents ? cutLabel(suggested) : "—"}
                </output>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setField("grams")}
            className={boxClass(field === "grams")}
          >
            <span className="text-sm text-texto-suave">
              {mode === "money" ? "Peso real que marca la balanza" : "Peso que marca la balanza"}
            </span>
            <span className="flex w-full items-baseline justify-between gap-3">
              <output
                className={cx(
                  "tnum leading-tight font-semibold tracking-tight",
                  mode === "money" ? "text-2xl" : "text-4xl",
                )}
                aria-label="Peso"
              >
                {formatKg(kg)}
              </output>
              <span className="tnum text-lg font-semibold">{formatMoney(amount)}</span>
            </span>
          </button>
          <p className="pui-text pui-text--sm text-texto-suave">
            {mode === "money"
              ? "Se cobra el peso real, no la plata pedida."
              : "Tipealo en gramos: 350 es 0,350 kg."}
          </p>
          {scale && (
            <Button
              variant="secondary"
              onClick={() => void readFromScale()}
              busy={reading}
              busyLabel="Leyendo la balanza…"
            >
              Leer balanza <Key>F8</Key>
            </Button>
          )}
          {scaleError && (
            <Notice tone="error" role="alert">
              {scaleError}
            </Notice>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {WEIGHT_SHORTCUTS.map(([label, g]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setGrams(String(g));
                  setField("grams");
                }}
                className="pui-chip min-h-11 justify-center"
              >
                {label}
              </button>
            ))}
          </div>
          <NumPad onKey={onKey} />
        </div>
      </div>
      <div className="pui-modal__foot">
        <Button variant="outline" onClick={onClose}>
          Cancelar <Key>Esc</Key>
        </Button>
        <Button
          disabled={mode === "money" && field === "money" ? !moneyCents : kg <= 0}
          onClick={next}
        >
          {mode === "money" && field === "money" ? "Ya corté" : `Agregar ${formatMoney(amount)}`}
          <Key>Enter</Key>
        </Button>
      </div>
    </Overlay>
  );
}
