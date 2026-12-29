import { formatMoney, MAX_CENTS, parseDecimal, parseMoney } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useMe } from "../../app/session";
import { offSuggestion, quickCreateProduct } from "../../data/catalog";
import { localDb } from "../../data/db";
import type { LocalProduct } from "../../data/types";
import { Button } from "../../ui/Button";
import { SelectField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { CategoryOptions } from "./CategoryOptions";

const LAST_CATEGORY = "mostrador.lastCategory";

/**
 * Alta rápida desde un código desconocido: nombre, precio y categoría; stock inicial opcional.
 * Diez segundos y sigue la venta. Si el código está en Open Food Facts, el nombre se completa solo.
 */
export function QuickCreateForm({
  code,
  onCreated,
  onCancel,
  submitLabel = "Guardar",
  withStock = true,
}: {
  code: string | null;
  onCreated: (p: LocalProduct) => void;
  onCancel?: () => void;
  submitLabel?: string;
  withStock?: boolean;
}) {
  const me = useMe();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [categoryId, setCategoryId] = useState(() => {
    try {
      return localStorage.getItem(LAST_CATEGORY) ?? "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cats = useQuery({
    queryKey: ["local-categories"],
    queryFn: () => localDb().categories.toArray(),
  });
  const off = useQuery({
    queryKey: ["off", code],
    queryFn: () => (code ? offSuggestion(code) : null),
    enabled: Boolean(code),
    staleTime: Infinity,
  });

  // Cada código nuevo arranca el formulario de cero.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia al cambiar el código
  useEffect(() => {
    setName("");
    setPrice("");
    setStock("");
    setError(null);
    nameRef.current?.focus();
  }, [code]);
  useEffect(() => {
    if (off.data?.found && off.data.name) setName((n) => n || (off.data?.name ?? ""));
  }, [off.data]);

  const priceCents = parseMoney(price);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Poné el nombre.");
    if (priceCents === null || priceCents <= 0)
      return setError("Poné el precio, por ejemplo 1500.");
    if (!me) return;
    setBusy(true);
    try {
      try {
        localStorage.setItem(LAST_CATEGORY, categoryId);
      } catch {}
      const n = stock.trim() ? parseDecimal(stock) : null;
      if (name.trim().length > 120) return setError("Nombre: como mucho 120 caracteres.");
      if (/[<>]/.test(name)) return setError("Nombre: no puede tener < ni >.");
      if (priceCents > MAX_CENTS)
        return setError(`Precio: no puede pasar de ${formatMoney(MAX_CENTS)}.`);
      if (n !== null && (n < 0 || !Number.isInteger(n)))
        return setError("Stock inicial: un número entero, por ejemplo 12.");
      const p = await quickCreateProduct(me.member.id, {
        name,
        priceCents,
        categoryId: categoryId || null,
        code,
        initialStock: n && n > 0 ? n : null,
      });
      onCreated(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar.");
    } finally {
      setBusy(false);
    }
  };

  const parents = (cats.data ?? []).filter((c) => !c.parentId);
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {code && (
        <div className="flex items-center justify-between gap-3 rounded-ui bg-neutro px-4 py-3">
          <span className="text-texto-suave">Código</span>
          <span className="tnum font-semibold">{code}</span>
        </div>
      )}
      <TextField
        ref={nameRef}
        label="Nombre"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Ej.: Galletitas de agua 200 g"
        hint={
          off.isFetching
            ? "Buscando el nombre en Open Food Facts…"
            : off.data?.found
              ? "Nombre sugerido por Open Food Facts"
              : undefined
        }
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Precio"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Ej.: 1500"
          hint={priceCents ? formatMoney(priceCents) : undefined}
        />
        {withStock ? (
          <TextField
            label="Stock inicial"
            inputMode="decimal"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="Opcional"
          />
        ) : (
          <span />
        )}
      </div>
      <SelectField
        label="Categoría"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">Sin categoría</option>
        <CategoryOptions
          categories={parents.map((c) => ({
            id: c.id,
            name: String(c.name),
            children: (cats.data ?? [])
              .filter((ch) => ch.parentId === c.id)
              .map((ch) => ({ id: ch.id, name: String(ch.name) })),
          }))}
        />
      </SelectField>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        {onCancel && (
          <Button variant="outline" size="lg" onClick={onCancel} className="sm:flex-1">
            Cancelar
          </Button>
        )}
        <Button type="submit" busy={busy} busyLabel="Guardando…" className="sm:flex-1" size="lg">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
