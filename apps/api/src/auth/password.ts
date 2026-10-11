import { newId } from "@mostrador/shared";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { authAccount, authUser, members } from "../db/schema/index";
import { ApiError } from "../lib/errors";
import type { Member } from "./pin";

export const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
export const MIN_PASSWORD = 8;

/**
 * Better Auth pide email: quien entra con usuario (sin email) tiene uno interno, que no se
 * muestra ni recibe correo.
 */
export const internalEmail = (username: string) => `${username}@usuarios.mostrador.invalid`;

/**
 * El dueño le pone (o le cambia) la contraseña a una persona: crea su cuenta si no tenía.
 * Así cajero y repositor entran con usuario y contraseña cuando el PIN está apagado.
 */
export async function setMemberPassword(
  db: Db,
  member: Member,
  password: string,
  hash: (p: string) => Promise<string> = hashPassword,
): Promise<void> {
  if (password.length < MIN_PASSWORD)
    throw new ApiError(
      400,
      "validation",
      `La contraseña tiene que tener al menos ${MIN_PASSWORD} caracteres.`,
    );
  const hashed = await hash(password);
  await db.transaction(async (tx) => {
    let userId = member.authUserId;
    if (!userId) {
      const email = member.email ?? (member.username ? internalEmail(member.username) : null);
      if (!email)
        throw new ApiError(400, "validation", "Poné un usuario o un email para que pueda entrar.");
      const [existing] = await tx.select().from(authUser).where(eq(authUser.email, email));
      userId = existing?.id ?? newId();
      if (!existing) await tx.insert(authUser).values({ id: userId, name: member.name, email });
      await tx
        .update(members)
        .set({ authUserId: userId, updatedAt: new Date() })
        .where(eq(members.id, member.id));
    }
    const [account] = await tx
      .select({ id: authAccount.id })
      .from(authAccount)
      .where(and(eq(authAccount.userId, userId), eq(authAccount.providerId, "credential")));
    if (account) {
      await tx
        .update(authAccount)
        .set({ password: hashed, updatedAt: new Date() })
        .where(eq(authAccount.id, account.id));
    } else {
      await tx.insert(authAccount).values({
        id: newId(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: hashed,
      });
    }
  });
}

/** El email de la cuenta con que entra una persona (el suyo o el interno). */
export async function loginEmailOf(db: Db, member: Member): Promise<string | null> {
  if (!member.authUserId) return null;
  const [u] = await db
    .select({ email: authUser.email })
    .from(authUser)
    .where(eq(authUser.id, member.authUserId));
  return u?.email ?? null;
}
