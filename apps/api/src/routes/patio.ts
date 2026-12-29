import { and, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import { z } from "zod";
import { LoginLimiter } from "../admin/session";
import type { AppEnv } from "../app";
import { verifyLogin } from "../auth/password";
import {
  closePatioSessions,
  exchangePatioCode,
  linkPatio,
  memberForPatio,
  PATIO_PATH,
  type PatioConfig,
  type PatioIdentity,
  type PatioTx,
  safeEqual,
  startPatio,
  verifyLogoutToken,
} from "../auth/patio";
import type { Member } from "../auth/pin";
import { members } from "../db/schema/index";
import { ApiError, conflict, notFound } from "../lib/errors";
import { log } from "../lib/log";
import { validate } from "../lib/validate";

const TX = "mostrador_patio";
/** Quién entró a Patio y todavía tiene que unir su usuario. */
const PENDING = "mostrador_patio_pendiente";
const MAX_AGE = 15 * 60;

type Options = { config: PatioConfig | null; secret: string; origin: string };
type Outcome = "unir" | "error" | "vencido" | "inactivo" | "sin-dueno";

/** Solo vuelve a una pantalla de la app: nunca a otro sitio ni a la API. */
function safeBack(value: string | undefined, origin: string): string {
  if (!value?.startsWith("/")) return "/";
  try {
    const url = new URL(value, origin);
    return url.origin === origin &&
      !url.pathname.startsWith("/api") &&
      !url.pathname.startsWith("//")
      ? url.pathname + url.search
      : "/";
  } catch {
    return "/";
  }
}

export function patioRoutes({ config, secret, origin }: Options) {
  const app = new Hono<AppEnv>();
  const limiter = new LoginLimiter();
  const cookie: CookieOptions = {
    path: PATIO_PATH,
    httpOnly: true,
    sameSite: "Lax",
    secure: origin.startsWith("https:"),
  };

  /** Cookie firmada, con su vencimiento y su nombre adentro para que no se intercambien. */
  const seal = (c: Context, name: string, value: object) =>
    setSignedCookie(
      c,
      name,
      Buffer.from(
        JSON.stringify({ ...value, for: name, exp: Date.now() + MAX_AGE * 1000 }),
      ).toString("base64url"),
      secret,
      { ...cookie, maxAge: MAX_AGE },
    );
  const unseal = async <T>(c: Context, name: string): Promise<T | null> => {
    const raw = await getSignedCookie(c, secret, name);
    if (!raw) return null;
    const data = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return data.for === name && data.exp > Date.now() ? (data as T) : null;
  };
  const pendingOf = (c: Context) => (config ? unseal<PatioIdentity>(c, PENDING) : null);

  const back = (c: Context, outcome: Outcome, path = "/") =>
    c.redirect(`${path}${path.includes("?") ? "&" : "?"}patio=${outcome}`);

  /** Abre la sesión de siempre (cookie de Better Auth), marcada con la sesión de Patio. */
  const open = async (c: Context<AppEnv>, member: Member, sid: string | null) => {
    if (!member.authUserId) throw new Error("La persona no tiene cuenta");
    const res = await c.get("auth").api.openPatioSession({
      body: { userId: member.authUserId, patioSid: sid ?? "" },
      headers: c.req.raw.headers,
      asResponse: true,
    });
    if (!res.ok) throw new Error(`No se pudo abrir la sesión (${res.status})`);
    for (const value of res.headers.getSetCookie()) c.header("set-cookie", value, { append: true });
    deleteCookie(c, PENDING, cookie);
  };

  app.use(`${PATIO_PATH.slice(4)}/*`, async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  });

  /** Quién volvió de Patio y todavía tiene que unir su usuario. */
  app.get("/patio/estado", async (c) => {
    const pending = await pendingOf(c);
    return c.json({ email: pending?.email ?? null });
  });

  /** Va con un enlace: `volver` es la pantalla donde estaba y `otra` pide la clave de nuevo. */
  app.get("/patio/login", async (c) => {
    if (!config) return back(c, "error");
    const { url, tx } = startPatio(config, {
      back: safeBack(c.req.query("volver"), origin),
      otherAccount: c.req.query("otra") !== undefined,
    });
    await seal(c, TX, tx);
    return c.redirect(url);
  });

  app.get("/patio/callback", async (c) => {
    const tx = await unseal<PatioTx>(c, TX);
    deleteCookie(c, TX, cookie); // de un solo uso
    if (!config) return back(c, "error");
    const { state, code, iss } = c.req.query();
    if (!tx || !safeEqual(state ?? "", tx.state)) return back(c, "vencido");
    // RFC 9207: la respuesta tiene que venir de la cuenta Patio y no de otro emisor.
    if (!code || (iss && iss !== config.issuer)) return back(c, "error", tx.back);
    const db = c.get("db");
    try {
      const who = await exchangePatioCode(config, code, tx);
      const member = await memberForPatio(db, who);
      if (member) {
        await open(c, member, who.sid);
        return c.redirect(tx.back);
      }
      // Instalación nueva: la primera cuenta es la del dueño y se crea en el ingreso.
      const [owner] = await db
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.role, "owner"), eq(members.active, true)))
        .limit(1);
      if (!owner) return back(c, "sin-dueno", tx.back);
      await seal(c, PENDING, who);
      return back(c, "unir", tx.back);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) return back(c, "inactivo", tx.back);
      log.error("no se pudo completar el ingreso con Patio", {
        requestId: c.get("requestId"),
        error: err instanceof Error ? err.message : String(err),
      });
      return back(c, "error", tx.back);
    }
  });

  const credentials = z.object({
    identifier: z.string().trim().min(1).max(120),
    password: z.string().min(1).max(200),
  });

  /** Por única vez: demuestra su usuario de Mostrador con la contraseña y lo une a su cuenta. */
  app.post("/patio/unir", validate("json", credentials), async (c) => {
    const pending = await pendingOf(c);
    if (!pending) throw conflict("El ingreso con Patio venció. Volvé a tocar «Entrar con Patio».");
    if (!limiter.attempt(pending.sub))
      throw new ApiError(429, "too_many", "Demasiados intentos. Probá de nuevo en 15 minutos.");
    const { identifier, password } = c.req.valid("json");
    const db = c.get("db");
    const found = await verifyLogin(db, { identifier }, password);
    limiter.success(pending.sub);
    const member = await linkPatio(db, found, pending.sub);
    await open(c, member, pending.sid);
    return c.json({ ok: true });
  });

  /** Patio avisa que se cerró una sesión: se cortan las que esa sesión abrió acá. */
  app.post("/patio/salida", async (c) => {
    if (!config) throw notFound("Esa dirección no existe.");
    const token = (await c.req.parseBody().catch(() => ({}) as Record<string, unknown>))
      .logout_token;
    if (typeof token !== "string") return c.body(null, 400);
    let target: { sub?: string; sid?: string };
    try {
      target = await verifyLogoutToken(config.issuer, token);
    } catch (err) {
      log.warn("aviso de cierre de Patio rechazado", {
        error: err instanceof Error ? err.message : String(err),
      });
      return c.body(null, 400);
    }
    await closePatioSessions(c.get("db"), target);
    return c.body(null, 200);
  });

  return app;
}
