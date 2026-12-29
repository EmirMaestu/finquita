import { formatQty, MAX_QTY, parseDecimal } from "@mostrador/shared";
import { useEffect, useState } from "react";
import { useGrant, useMe } from "../../app/session";
import { localStock } from "../../data/catalog";
import { localDb } from "../../data/db";
import { ADJUST_REASONS, type AdjustReason, adjustStockLocal } from "../../data/stock";
import { Button } from "../../ui/Button";
import { askConfirm } from "../../ui/confirm";
import { SelectField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/toast";

const MODES = [
  { id: "out", label: "Sale" },
  { id: "in", label: "Entra" },
  { id: "real", label: "Stock real" },
] as const;

/** Ajuste de stock: cantidad que entra o sale (o el stock real), motivo y nota. */
export function AdjustStockSheet({
  productId,
  onClose,
}: {
  productId: string;
  onClose: () => void;
}) {
  const me = useMe();
  const grant = useGrant("adjust_stock");
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<"unit" | "kg">("unit");
  const [stock, setStock] = useState<number | null>(null);
  const [mode, setMode] = useState<"out" | "in" | "real">("out");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState<AdjustReason>("waste");
  const [note, setNote] = useState("");
  useEffect(() => {
    void (async () => {
      const p = await localDb().products.get(productId);
      if (!p) return;
      setName(p.name);
      setUnit(p.saleUnit === "unit" ? "unit" : "kg");
      setStock(await localStock(p));
    })();
  }, [productId]);
  const n = parseDecimal(value) ?? Number.NaN;
  const wholeOnly = unit === "unit" && Number.isFinite(n) && !Number.isInteger(n);
  const noteLong = note.length > 500;
  const valid =
    value.trim() !== "" &&
    Number.isFinite(n) &&
    n <= MAX_QTY &&
    (mode === "real" ? n >= 0 : n > 0) &&
    !wholeOnly &&
    !noteLong;
  const invalidText =
    value.trim() === "" || valid || (noteLong && Number.isFinite(n) && !wholeOnly)
      ? null
      : !Number.isFinite(n)
        ? "Poné una cantidad, por ejemplo 12 o 1,5"
        : n > MAX_QTY
          ? "Es demasiado: revisá la cantidad"
          : wholeOnly
            ? "Se vende por unidad: poné un número entero, por ejemplo 2"
            : mode === "real"
              ? "El stock real no puede ser negativo"
              : "La cantidad tiene que ser mayor que 0";
  const delta = mode === "real" ? n - (stock ?? 0) : mode === "in" ? n : -n;
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!me || !valid || stock === null || busy) return;
    const after = Math.round((stock + delta) * 1000) / 1000;
    if (
      after < 0 &&
      !(await askConfirm({
        title: "El stock queda en negativo",
        body: `Con este ajuste queda en ${formatQty(after, unit).replace("-", "−")}. Si contaste lo que hay, usá “Stock real”.`,
        confirm: "Ajustar igual",
      }))
    )
      return;
    setBusy(true);
    try {
      await adjustStockLocal({
        memberId: me.member.id,
        productId,
        ...(mode === "real" ? { realQty: n } : { qty: delta }),
        reason,
        note: note.trim() || null,
        needsApproval: grant === "approval",
        currentStock: stock,
      });
      toast({
        text: grant === "approval" ? "Ajuste enviado: queda para aprobar" : "Stock ajustado",
      });
      onClose();
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : "No se pudo ajustar.", tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Ajustar stock · ${name}`}
      footer={
        <Button className="flex-1" onClick={() => submit()} disabled={!valid || busy}>
          {grant === "approval" ? "Enviar para aprobar" : "Ajustar stock"}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-texto-suave">
          Según el sistema hay{" "}
          <strong className="font-semibold text-texto">
            {stock === null ? "…" : formatQty(stock, unit)}
          </strong>
        </p>
        <Segmented
          fill
          label="Qué pasó con el stock"
          value={mode}
          onChange={setMode}
          options={MODES}
        />
        <TextField
          label={mode === "real" ? "Stock real contado" : "Cantidad"}
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={unit === "kg" ? "Ej.: 0,500" : "Ej.: 2"}
          error={invalidText}
          hint={
            valid && stock !== null
              ? `Queda en ${formatQty(Math.round((stock + delta) * 1000) / 1000, unit)}`
              : undefined
          }
        />
        <SelectField
          label="Motivo"
          value={reason}
          onChange={(e) => setReason(e.target.value as AdjustReason)}
        >
          {Object.entries(ADJUST_REASONS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Nota"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Opcional"
          error={noteLong ? "Nota: como mucho 500 caracteres." : undefined}
        />
        {grant === "approval" && (
          <Notice tone="warn">Queda pendiente hasta que lo apruebe un encargado o el dueño.</Notice>
        )}
      </div>
    </Sheet>
  );
}
