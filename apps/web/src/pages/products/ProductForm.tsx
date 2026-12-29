import {
  formatMoney,
  formatPercent,
  marginOnCostBp,
  moneyInput,
  parseDecimal,
  parseMoney,
  priceFromMargin,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useCan } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { ApiError, api } from "../../data/api";
import { fetchCategories, type ProductDetail, type ProductItem } from "../../data/products";
import { scanRouter } from "../../scan/GlobalScan";
import { Button, IconButton } from "../../ui/Button";
import { SelectField, TextField, Toggle } from "../../ui/Field";
import { MoreFields } from "../../ui/MoreFields";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/toast";
import { CategoryOptions } from "./CategoryOptions";
import { ComboEditor, type ComboItem, localComboItems } from "./ProductExtras";
import { saveSupplierLink, useCanLinkSuppliers } from "./SupplierLinkSheet";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Sin producto: alta. Con producto: edición. */
  product?: ProductItem | ProductDetail | null;
  onSaved?: (p: ProductItem) => void;
  initialCode?: string;
};

/** Alta y edición de producto: nombre, categoría, precio (y costo con permiso), códigos y stock. */
export function ProductForm({ open, onClose, product, onSaved, initialCode }: Props) {
  const phone = useViewport().layout === "phone";
  // Mientras la hoja está abierta, lo escaneado (pistola o cámara) va al campo de códigos.
  useEffect(() => {
    if (!open) return;
    return scanRouter.claim((code) => {
      scanRouter.closeCamera();
      setCodes((c) => {
        const list = c
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        return list.includes(code) ? c : [...list, code].join(", ");
      });
    });
  }, [open]);
  const qc = useQueryClient();
  const seeCosts = useCan("view_costs");
  const cats = useQuery({ queryKey: ["categories"], queryFn: fetchCategories, enabled: open });
  const editing = Boolean(product);
  const canLink = useCanLinkSuppliers();
  const suppliers = useQuery({
    queryKey: ["suppliers-light"],
    queryFn: () => api<{ id: string; name: string }[]>("/api/suppliers?light=1"),
    enabled: open && !editing && canLink,
  });
  const [supplierId, setSupplierId] = useState("");
  const [supplierCode, setSupplierCode] = useState("");
  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? "");
  const [price, setPrice] = useState(moneyInput(product?.priceCents));
  const [cost, setCost] = useState(moneyInput(product?.costCents ?? null));
  const [codes, setCodes] = useState(
    (product?.barcodes ?? (initialCode ? [initialCode] : [])).join(", "),
  );
  const [plu, setPlu] = useState(product?.internalCode ?? "");
  const [unit, setUnit] = useState<"unit" | "kg">(product?.saleUnit === "kg" ? "kg" : "unit");
  const [minStock, setMinStock] = useState(
    product?.minStock != null ? String(product.minStock).replace(".", ",") : "",
  );
  const [initialStock, setInitialStock] = useState("");
  const [location, setLocation] = useState(product?.location ?? "");
  const [fixedPrice, setFixedPrice] = useState(product?.fixedPrice ?? false);
  const [adult, setAdult] = useState(product?.ageRestricted ?? false);
  const [quick, setQuick] = useState(product?.quickButton ?? false);
  const [askPrice, setAskPrice] = useState(product?.priceAtCheckout ?? false);
  const [kind, setKind] = useState<"product" | "combo">(
    product?.kind === "combo" ? "combo" : "product",
  );
  const [combo, setCombo] = useState<ComboItem[]>([]);
  useEffect(() => {
    if (product?.kind === "combo") void localComboItems(product.id).then(setCombo);
  }, [product?.id, product?.kind]);
  const [error, setError] = useState<string | null>(null);

  const priceCents = parseMoney(price);
  const costCents = parseMoney(cost);
  const margin = costCents && priceCents ? marginOnCostBp(costCents, priceCents) : null;
  const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : null);

  const save = useMutation({
    mutationFn: async () => {
      const changes: Record<string, unknown> = {
        name: name.trim(),
        categoryId: categoryId || null,
        priceCents,
        internalCode: plu.trim() || null,
        saleUnit: unit,
        minStock: num(minStock),
        location: location.trim() || null,
        fixedPrice,
        ageRestricted: adult,
        quickButton: quick,
        priceAtCheckout: askPrice,
      };
      if (!product) changes.kind = kind;
      const comboItems =
        kind === "combo" ? combo.map((c) => ({ productId: c.productId, qty: c.qty })) : undefined;
      if (seeCosts) changes.costCents = costCents;
      const barcodes = codes
        .split(/[,\s]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      if (!product) {
        const stock = num(initialStock);
        const created = await api<ProductItem>("/api/products", {
          body: {
            ...changes,
            barcodes,
            ...(stock && kind !== "combo" ? { initialStock: stock } : {}),
            ...(comboItems ? { comboItems } : {}),
          },
        });
        if (supplierId) {
          // El producto ya existe: si falla el vínculo, se avisa y se agrega desde la ficha.
          try {
            await saveSupplierLink(supplierId, {
              productId: created.id,
              supplierCode: supplierCode.trim() || null,
              isPrimary: true,
              ...(seeCosts && costCents != null ? { costCents } : {}),
            });
            await qc.invalidateQueries({ queryKey: ["supplier", supplierId] });
          } catch {
            toast({
              text: "Producto guardado, pero no se pudo vincular el proveedor. Agregalo desde la ficha, en Proveedores.",
              tone: "error",
              ms: 8000,
            });
          }
        }
        return created;
      }
      const updated = await api<ProductItem>(`/api/products/${product.id}`, {
        method: "PATCH",
        body: { changes, ...(comboItems ? { comboItems } : {}) },
      });
      const added = barcodes.filter((c) => !product.barcodes.includes(c));
      const removed = product.barcodes.filter((c) => !barcodes.includes(c));
      for (const code of added)
        await api(`/api/products/${product.id}/barcodes`, { body: { code } });
      for (const code of removed)
        await api(`/api/products/${product.id}/barcodes/${code}`, { method: "DELETE" });
      return { ...updated, barcodes };
    },
    onSuccess: async (p) => {
      await qc.invalidateQueries({ queryKey: ["products"] });
      await qc.invalidateQueries({ queryKey: ["product", p.id] });
      onSaved?.(p);
      onClose();
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "No se pudo guardar. Revisá la conexión."),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Poné el nombre del producto.");
    if (priceCents === null) return setError("Poné un precio válido, por ejemplo 6900.");
    if (kind === "combo" && !combo.length) return setError("Agregá los componentes del combo.");
    if (/[<>]/.test(name)) return setError("Nombre: no puede tener < ni >.");
    const badCode = codes
      .split(/[,\s]+/)
      .map((c) => c.trim())
      .filter(Boolean)
      .find((c) => !/^\d{4,14}$/.test(c));
    if (badCode)
      return setError(`Código "${badCode}": un código de barras tiene de 4 a 14 números.`);
    if (cost.trim() && (parseMoney(cost) === null || (parseMoney(cost) ?? 0) < 0))
      return setError("Costo: poné un monto, por ejemplo 4500.");
    const ms = minStock.trim() ? parseDecimal(minStock) : null;
    if (minStock.trim() && (ms === null || ms < 0))
      return setError("Stock mínimo: no puede ser negativo.");
    if (ms !== null && unit === "unit" && !Number.isInteger(ms))
      return setError("Stock mínimo: se vende por unidad, poné un número entero.");
    const is = initialStock.trim() ? parseDecimal(initialStock) : null;
    if (initialStock.trim() && (is === null || is < 0))
      return setError("Stock inicial: no puede ser negativo.");
    if (is !== null && unit === "unit" && !Number.isInteger(is))
      return setError("Stock inicial: se vende por unidad, poné un número entero.");
    save.mutate();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? "Editar producto" : "Nuevo producto"}
      wide
      error={error}
      footer={
        <>
          <Button variant="outline" onClick={onClose} className="flex-1 lg:flex-none">
            Cancelar
          </Button>
          <div className="hidden flex-1 lg:block" />
          <Button
            type="submit"
            form="product-form"
            busy={save.isPending}
            busyLabel="Guardando…"
            className="flex-1 lg:flex-none"
          >
            Guardar
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TextField
          label="Nombre y presentación"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej.: Yerba Playadito 1 kg"
          className="lg:col-span-2"
        />
        <SelectField
          label="Categoría"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">Sin categoría</option>
          {/* Opciones planas ("Almacén", "Almacén › Infusiones"): con grupos, la lista se leía
              como si solo existiera "Sin categoría" (ronda 3). */}
          <CategoryOptions categories={cats.data} />
        </SelectField>
        {(!editing || kind === "combo") && (
          <SelectField
            label="Tipo"
            value={kind}
            disabled={editing}
            onChange={(e) => setKind(e.target.value as "product" | "combo")}
            hint={kind === "combo" ? "Descuenta el stock de cada componente." : undefined}
          >
            <option value="product">Producto</option>
            <option value="combo">Combo</option>
          </SelectField>
        )}
        {kind === "combo" && <ComboEditor items={combo} onChange={setCombo} selfId={product?.id} />}
        <SelectField
          label="Se vende por"
          value={unit}
          onChange={(e) => setUnit(e.target.value as "unit" | "kg")}
        >
          <option value="unit">Unidad</option>
          <option value="kg">Kilo (pesable)</option>
        </SelectField>
        {seeCosts && (
          <TextField
            label="Costo"
            inputMode="decimal"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="Ej.: 4850"
            hint={
              costCents
                ? `Con 40 % de ganancia: ${formatMoney(priceFromMargin(costCents, 4000, 5000))}`
                : "Si no lo sabés, dejalo vacío."
            }
          />
        )}
        <TextField
          label={unit === "kg" ? "Precio por kilo" : "Precio de venta"}
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Ej.: 6900"
          hint={margin !== null ? `Ganancia ${formatPercent(margin)} sobre el costo` : undefined}
          error={
            margin !== null && margin < 0 ? "El precio está debajo del costo: pierde plata." : null
          }
        />
        <div className="flex items-start gap-2">
          <TextField
            label="Códigos de barras"
            value={codes}
            onChange={(e) => setCodes(e.target.value)}
            placeholder="Ej.: 7791234000012"
            hint={
              phone
                ? "Escanealo con la cámara o escribilo."
                : "Escanealo con la pistola o escribilo. Si tiene varios, separalos con coma."
            }
            className="flex-1"
          />
          {phone && (
            <IconButton
              label="Escanear el código con la cámara"
              onClick={() => scanRouter.openCamera()}
              tone="soft"
              className="mt-7 shrink-0"
            >
              <Camera aria-hidden />
            </IconButton>
          )}
        </div>
        <TextField
          label="Stock mínimo"
          inputMode="decimal"
          value={minStock}
          onChange={(e) => setMinStock(e.target.value)}
          placeholder="Ej.: 8"
        />
        {!editing && kind !== "combo" && (
          <TextField
            label="Stock inicial"
            inputMode="decimal"
            value={initialStock}
            onChange={(e) => setInitialStock(e.target.value)}
            placeholder="Opcional"
          />
        )}
        {/* Lo pesable necesita su código interno a la vista; lo demás es opcional y va plegado. */}
        {unit === "kg" && (
          <TextField
            label="Código interno (el de la planilla)"
            value={plu}
            onChange={(e) => setPlu(e.target.value)}
            placeholder="Ej.: 1042"
            hint="Para pesables y botones rápidos."
          />
        )}
        <div className="lg:col-span-2">
          <MoreFields
            open={Boolean(
              location || fixedPrice || adult || quick || askPrice || (unit !== "kg" && plu),
            )}
          >
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {unit !== "kg" && (
                <TextField
                  label="Código interno (el de la planilla)"
                  value={plu}
                  onChange={(e) => setPlu(e.target.value)}
                  placeholder="Ej.: 1042"
                  hint="Para pesables y botones rápidos."
                />
              )}
              {!editing && canLink && (
                <>
                  <SelectField
                    label="Proveedor principal"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    hint={
                      suppliers.isError
                        ? "No pudimos traer los proveedores. Lo podés agregar después desde la ficha."
                        : "Opcional. Lo usa el pedido sugerido."
                    }
                  >
                    <option value="">{suppliers.isPending ? "Cargando…" : "Sin proveedor"}</option>
                    {(suppliers.data ?? []).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </SelectField>
                  <TextField
                    label="Código del proveedor"
                    value={supplierCode}
                    onChange={(e) => setSupplierCode(e.target.value)}
                    placeholder="Ej.: YPL-1K"
                    maxLength={40}
                    disabled={!supplierId}
                    hint={supplierId ? "Opcional." : "Elegí primero el proveedor."}
                  />
                </>
              )}
              <TextField
                label="Ubicación"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ej.: Góndola 3"
              />
              <div className="flex flex-col lg:col-span-2">
                <Toggle
                  label="Precio fijo"
                  hint="Queda afuera del cambio masivo de precios (cigarrillos)."
                  checked={fixedPrice}
                  onChange={setFixedPrice}
                />
                <Toggle
                  label="Mayores de 18"
                  hint="Acordate de pedir documento al vender."
                  checked={adult}
                  onChange={setAdult}
                />
                <Toggle
                  label="Precio al cobrar"
                  hint="Al agregarlo en Vender se tipea el importe. Descuenta stock igual."
                  checked={askPrice}
                  onChange={setAskPrice}
                />
                <Toggle
                  label="Botón rápido en Vender"
                  hint="Para lo que no tiene código: pan, fiambres, verdura."
                  checked={quick}
                  onChange={setQuick}
                />
              </div>
            </div>
          </MoreFields>
        </div>
      </form>
    </Sheet>
  );
}
