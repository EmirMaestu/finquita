import type { SalePriceList } from "@mostrador/shared";
import { localDb } from "./db";
import { useLive } from "./live";

/** Listas de precios de venta de la copia local (activas), si la función está prendida. */
export function useLocalPriceLists(enabled: boolean): SalePriceList[] {
  return useLive(
    async () => {
      if (!enabled) return [];
      const rows = (await localDb().price_lists.toArray()) as unknown as (SalePriceList & {
        deletedAt?: string | null;
      })[];
      return rows
        .filter((l) => !l.deletedAt && l.active !== false)
        .map((l) => ({ ...l, items: l.items ?? [] }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    [enabled],
    [],
  );
}
