import { formatMoney } from "@mostrador/shared";
import { useEffect, useId, useState } from "react";
import { localDb } from "../data/db";
import type { LocalProduct } from "../data/types";
import { List, Row } from "./List";
import { SearchField } from "./SearchField";

/** Busca un producto en la copia local y lo elige (componentes de un combo, precios propios). */
export function ProductPicker({
  label,
  onPick,
  keep = () => true,
}: {
  label: string;
  onPick: (p: LocalProduct) => void;
  /** Cuáles se pueden elegir. */
  keep?: (p: LocalProduct) => boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<LocalProduct[]>([]);
  const t = query.trim().toLowerCase();
  // biome-ignore lint/correctness/useExhaustiveDependencies: el filtro es estable por pantalla
  useEffect(() => {
    if (t.length < 2) {
      setFound([]);
      return;
    }
    let old = false;
    void localDb()
      .products.filter((p) => p.active !== false && keep(p) && p.name.toLowerCase().includes(t))
      .limit(6)
      .toArray()
      .then((r) => {
        if (!old) setFound(r);
      });
    return () => {
      old = true;
    };
  }, [t]);
  return (
    <div className="pui-field">
      <span id={id} className="pui-field__label">
        {label}
      </span>
      <SearchField
        label={label}
        value={query}
        onChange={setQuery}
        placeholder="Buscá un producto"
      />
      {found.length > 0 ? (
        <List card label="Productos encontrados">
          {found.map((p) => (
            <Row
              key={p.id}
              dense
              title={p.name}
              trailing={formatMoney(p.priceCents)}
              onClick={() => {
                onPick(p);
                setQuery("");
              }}
            />
          ))}
        </List>
      ) : (
        t.length >= 2 && (
          <span className="pui-field__hint" role="status">
            Ningún producto se llama así.
          </span>
        )
      )}
    </div>
  );
}
