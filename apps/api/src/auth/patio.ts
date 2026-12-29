import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import type { Db } from "../db/client";
import { authSession, members } from "../db/schema/index";
import { audit } from "../lib/audit";
import { conflict, forbidden } from "../lib/errors";
import { ensureAuthUser } from "./password";
import type { Member } from "./pin";

/**
 * Ingreso con la cuenta Patio (OpenID Connect: código con PKCE). La cuenta dice QUIÉN es la
 * persona; el equipo, los roles y las sesiones siguen siendo de Mostrador. Apagado si no hay
 * PATIO_URL y PATIO_CLIENT_SECRET.
 */
const CLIENT_ID = "finquita";
export const PATIO_PATH = "/api/patio";

export type PatioConfig = { issuer: string; secret: string; redirectUri: string };

export function patioConfigFromEnv(baseURL: string): PatioConfig | null {
  const { PATIO_URL, PATIO_CLIENT_SECRET } = process.env;
  if (!PATIO_URL || !PATIO_CLIENT_SECRET) return null;
  const url = new URL(PATIO_URL);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    throw new Error("PATIO_URL inválida: en producción tiene que ser https://");
  return {
    issuer: url.origin,
    secret: PATIO_CLIENT_SECRET,
    redirectUri: `${new URL(baseURL).origin}${PATIO_PATH}/callback`,
  };
}

/** Lo que hay que recordar entre que se va a Patio y vuelve. */
export type PatioTx = { state: string; nonce: string; verifier: string; back: string };
export type PatioIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  sid: string | null;
};

const random = () => randomBytes(32).toString("base64url");

export function startPatio(
  config: PatioConfig,
  opts: { back: string; otherAccount: boolean },
): { url: string; tx: PatioTx } {
  const tx = { state: random(), nonce: random(), verifier: random(), back: opts.back };
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid profile email",
    state: tx.state,
    nonce: tx.nonce,
    code_challenge: createHash("sha256").update(tx.verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  // La Mac del mostrador la usan varios: pide la clave aunque quede abierta otra sesión de Patio.
  if (opts.otherAccount) query.set("prompt", "login");
  return { url: `${config.issuer}/api/auth/oauth2/authorize?${query}`, tx };
}

/** Comparación en tiempo constante; se comparan hashes para no filtrar el largo. */
export function safeEqual(a: string, b: string): boolean {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Valida los datos del ID token. No se verifica la firma porque llega directo de la cuenta Patio
 * por TLS (OpenID Connect Core §3.1.3.7, punto 6): nunca usar esto con un token del navegador.
 */
function identityFrom(idToken: string, issuer: string, nonce: string): PatioIdentity {
  const claims = decodeJwt(idToken);
  if (claims.iss !== issuer || claims.aud !== CLIENT_ID || claims.nonce !== nonce)
    throw new Error("ID token de otro emisor, otra app u otro ingreso");
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now())
    throw new Error("ID token vencido");
  if (!claims.sub || typeof claims.email !== "string") throw new Error("ID token sin sub o email");
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true,
    sid: typeof claims.sid === "string" ? claims.sid : null,
  };
}

export async function exchangePatioCode(
  config: PatioConfig,
  code: string,
  tx: PatioTx,
): Promise<PatioIdentity> {
  const basic = Buffer.from(`${CLIENT_ID}:${encodeURIComponent(config.secret)}`).toString("base64");
  const res = await fetch(`${config.issuer}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { authorization: `Basic ${basic}` },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      code_verifier: tx.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as {
    id_token?: unknown;
    error?: string;
  } | null;
  if (!res.ok || typeof body?.id_token !== "string")
    throw new Error(
      `Patio rechazó el canje del código (${res.status}: ${body?.error ?? "sin detalle"})`,
    );
  return identityFrom(body.id_token, config.issuer, tx.nonce);
}

const LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Valida el aviso de cierre de Patio (Back-Channel Logout §2.6). Este sí llega de afuera. */
export async function verifyLogoutToken(
  issuer: string,
  token: string,
): Promise<{ sub?: string; sid?: string }> {
  const keys = keySets.get(issuer) ?? createRemoteJWKSet(new URL(`${issuer}/api/auth/jwks`));
  keySets.set(issuer, keys);
  const { payload } = await jwtVerify(token, keys, {
    issuer,
    audience: CLIENT_ID,
    typ: "logout+jwt",
    maxTokenAge: "5m",
  });
  const events = payload.events as Record<string, unknown> | undefined;
  if (typeof events?.[LOGOUT_EVENT] !== "object" || "nonce" in payload)
    throw new Error("No es un aviso de cierre");
  const sid = typeof payload.sid === "string" ? payload.sid : undefined;
  if (!sid && !payload.sub) throw new Error("El aviso no dice qué sesión cerrar");
  return { sub: payload.sub, sid };
}

// ── Personas de Mostrador ───────────────────────────────────────────────────

const inactive = () => forbidden("Esta persona está desactivada. Hablá con el dueño.");

/**
 * A quién corresponde esa cuenta Patio: a quien ya está unida o, si el email está confirmado,
 * a quien el dueño cargó con ese email (se une en el momento). null: falta unirla a mano.
 */
export async function memberForPatio(db: Db, who: PatioIdentity): Promise<Member | null> {
  const [linked] = await db.select().from(members).where(eq(members.patioSub, who.sub));
  if (linked && !linked.active) throw inactive();
  if (linked) return linked;
  if (!who.emailVerified) return null;
  const [byEmail] = await db.select().from(members).where(eq(members.email, who.email));
  if (!byEmail || byEmail.patioSub) return null;
  if (!byEmail.active) throw inactive();
  return linkPatio(db, byEmail, who.sub);
}

/** Une la cuenta Patio con una persona ya identificada. Nunca pisa la de otra cuenta. */
export async function linkPatio(db: Db, member: Member, sub: string): Promise<Member> {
  if (member.patioSub === sub) return member;
  const [other] = await db
    .select({ name: members.name })
    .from(members)
    .where(eq(members.patioSub, sub));
  if (other) throw conflict(`Tu cuenta Patio ya está unida a ${other.name}.`);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(members)
      .set({ patioSub: sub, updatedAt: new Date() })
      .where(and(eq(members.id, member.id), isNull(members.patioSub)))
      .returning();
    if (!row)
      throw conflict(
        "Ese usuario ya está unido a otra cuenta Patio. Pedile al dueño que lo desuna.",
      );
    await audit(tx, {
      action: "member.patio_linked",
      entityType: "member",
      entityId: row.id,
      memberId: row.id,
    });
    return { ...row, authUserId: await ensureAuthUser(tx, row) };
  });
}

/** Desune la cuenta Patio y cierra lo que esa cuenta tenía abierto. */
export async function unlinkPatio(db: Db, memberId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(members)
      .set({ patioSub: null, updatedAt: new Date() })
      .where(and(eq(members.id, memberId), isNotNull(members.patioSub)))
      .returning({ userId: members.authUserId });
    if (row?.userId)
      await tx
        .delete(authSession)
        .where(and(eq(authSession.userId, row.userId), isNotNull(authSession.patioSid)));
    return Boolean(row);
  });
}

/** Aviso de cierre: corta lo que abrió esa sesión de Patio o, sin `sid`, todo lo de la cuenta. */
export async function closePatioSessions(
  db: Db,
  { sub, sid }: { sub?: string; sid?: string },
): Promise<void> {
  if (sid) {
    await db.delete(authSession).where(eq(authSession.patioSid, sid));
  } else if (sub) {
    const mine = db
      .select({ id: members.authUserId })
      .from(members)
      .where(eq(members.patioSub, sub));
    await db
      .delete(authSession)
      .where(and(inArray(authSession.userId, mine), isNotNull(authSession.patioSid)));
  }
}
