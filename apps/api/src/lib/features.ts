import { DEFAULT_FEATURES, type Features } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { settings } from "../db/schema/index";
import type { DbOrTx } from "../domain/types";

/** Ajustes > Funciones, mezclado con lo de fábrica (modo simple). */
export async function features(db: DbOrTx): Promise<Features> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "features"));
  return { ...DEFAULT_FEATURES, ...((row?.value as Partial<Features> | undefined) ?? {}) };
}

/** "PIN en el mostrador" (spec-cambios C1): apagado por defecto. */
export async function pinEnabled(db: DbOrTx): Promise<boolean> {
  return (await features(db)).pin;
}
