import { MIN_PASSWORD, newId, USERNAME_RE } from "@mostrador/shared";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { authAccount, authUser, members } from "../db/schema/index";
import { ApiError, forbidden, unauthorized } from "../lib/errors";
import type { Member } from "./pin";

export { MIN_PASSWORD, USERNAME_RE };

/**
 * Better Auth pide email: quien entra con usuario (sin email) tiene uno interno, que no se
 * muestra ni recibe correo.
 */
export const internalEmail = (username: string) => `${username}@usuarios.mostrador.invalid`;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** La cuenta (Better Auth) de una persona: la que tiene o una nueva, todavía sin contraseña. */
export async function ensureAuthUser(tx: Tx, member: Member): Promise<string> {
  if (member.authUserId) return member.authUserId;
  const email = member.email ?? (member.username ? internalEmail(member.username) : null);
  if (!email)
    throw new ApiError(400, "validation", "Poné un usuario o un email para que pueda entrar.");
  const [existing] = await tx.select().from(authUser).where(eq(authUser.email, email));
  const userId = existing?.id ?? newId();
  if (!existing) await tx.insert(authUser).values({ id: userId, name: member.name, email });
  await tx
    .update(members)
    .set({ authUserId: userId, updatedAt: new Date() })
    .where(eq(members.id, member.id));
  return userId;
}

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
    const userId = await ensureAuthUser(tx, member);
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

/** Usuario, email o persona elegida en la lista. */
export type LoginWho = { identifier?: string; memberId?: string };

const wrongLogin = () => unauthorized("El usuario o la contraseña no son correctos.");

/** De lo que se tipeó en el ingreso, la persona (si está cargada) y el email de su cuenta. */
export async function findLogin(
  db: Db,
  { identifier, memberId }: LoginWho,
): Promise<{ member: Member | undefined; email: string }> {
  const id = identifier?.toLowerCase();
  const where = memberId
    ? eq(members.id, memberId)
    : id
      ? eq(id.includes("@") ? members.email : members.username, id)
      : null;
  const [member] = where ? await db.select().from(members).where(where) : [];
  if (member && !member.active)
    throw forbidden("Esta persona está desactivada. Hablá con el dueño.");
  const email = member ? await loginEmailOf(db, member) : id?.includes("@") ? id : null;
  if (!email) {
    if (member) throw unauthorized("Todavía no tenés contraseña. Pedile al dueño que te la ponga.");
    throw wrongLogin();
  }
  return { member, email };
}

/** Comprueba usuario y contraseña sin abrir una sesión. */
export async function verifyLogin(db: Db, who: LoginWho, password: string): Promise<Member> {
  const { member } = await findLogin(db, who);
  const [account] = member?.authUserId
    ? await db
        .select({ hash: authAccount.password })
        .from(authAccount)
        .where(
          and(eq(authAccount.userId, member.authUserId), eq(authAccount.providerId, "credential")),
        )
    : [];
  if (!member || !account?.hash || !(await verifyPassword({ hash: account.hash, password })))
    throw wrongLogin();
  return member;
}
