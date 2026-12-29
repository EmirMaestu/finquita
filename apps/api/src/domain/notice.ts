import type { Permission } from "@mostrador/shared";
import { eq } from "drizzle-orm";
import { members } from "../db/schema/index";
import { audit } from "../lib/audit";
import { type NewAlert, raiseAlert } from "./alerts";
import type { DbOrTx, OpContext } from "./types";

/**
 * Con el PIN apagado, lo que pedía PIN se hace igual ("Sí, con aviso"): queda en Actividad y,
 * si corresponde, avisa al dueño. Devuelve true si la acción fue con aviso.
 */
export async function withNotice(
  tx: DbOrTx,
  ctx: OpContext,
  perm: Permission,
  a: {
    action: string;
    entityType: string;
    entityId: string | null;
    after?: unknown;
    note?: string | null;
    alert?: NewAlert;
  },
): Promise<boolean> {
  if (ctx.grant(perm) !== "notice") return false;
  await audit(tx, {
    action: a.action,
    entityType: a.entityType,
    entityId: a.entityId,
    after: a.after ?? null,
    note: a.note ?? null,
    memberId: ctx.memberId,
    deviceId: ctx.deviceId,
    at: ctx.at,
  });
  if (a.alert) await raiseAlert(tx, a.alert);
  return true;
}

/** El nombre de quien hizo la operación (para el texto del aviso). */
export async function memberName(tx: DbOrTx, id: string): Promise<string> {
  const [m] = await tx.select({ name: members.name }).from(members).where(eq(members.id, id));
  return m?.name ?? "";
}
