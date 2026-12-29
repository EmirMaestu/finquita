import { eq } from "drizzle-orm";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { auditLog, authSession, members } from "../src/db/schema/index";
import { memberId, withPassword } from "./helpers/actors";
import { TEST_AUTH, TestClient } from "./helpers/client";
import { useSeededDb } from "./helpers/seeded";

const ref = useSeededDb({ pin: false });
const ISSUER = "https://cuenta.example.com";
const patio = {
  issuer: ISSUER,
  secret: "secreto",
  redirectUri: "https://almacen.example.com/api/patio/callback",
};
const app = () => createApp({ db: ref.t.db, auth: TEST_AUTH, patio });
afterEach(() => vi.unstubAllGlobals());

const unsigned = (claims: object) =>
  `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;

/** Va a Patio y vuelve como `sub`; devuelve adónde manda. */
async function enter(
  c: TestClient,
  sub: string,
  opts: { query?: string; back?: Record<string, string>; claims?: object } = {},
) {
  const start = await c.get(`/api/patio/login${opts.query ?? ""}`);
  const url = new URL(start.location ?? "");
  const token = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({
      id_token: unsigned({
        iss: ISSUER,
        aud: "finquita",
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: url.searchParams.get("nonce"),
        sub,
        sid: `s-${sub}`,
        email: `${sub}@example.com`,
        email_verified: true,
        ...opts.claims,
      }),
    }),
  );
  vi.stubGlobal("fetch", token);
  const back = new URLSearchParams({
    code: "abc",
    state: url.searchParams.get("state") ?? "",
    iss: ISSUER,
    ...opts.back,
  });
  const res = await c.get(`/api/patio/callback?${back}`);
  return { to: res.location, url, token };
}
const link = (c: TestClient, identifier = "tomas", password = "tomas2026") =>
  c.post("/api/patio/unir", { identifier, password });
const me = async (c: TestClient) => (await c.get("/api/me")).body.member?.name ?? null;
const julian = { claims: { email: "Julian@LaEsquina.example" } };

describe("entrar con Patio", () => {
  it("el cajero une su usuario una sola vez y después entra directo", async () => {
    const c = new TestClient(app());
    const { to, url, token } = await enter(c, "p-1");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "finquita",
      redirect_uri: patio.redirectUri,
      code_challenge_method: "S256",
      scope: "openid profile email",
    });
    expect(url.searchParams.has("prompt")).toBe(false);
    expect(String(token.mock.calls[0]?.[1].body)).toContain("code_verifier=");
    expect(to).toBe("/?patio=unir");
    expect((await c.get("/api/patio/estado")).body).toEqual({ email: "p-1@example.com" });
    expect(await me(c)).toBeNull();

    expect((await link(c, "tomas", "mala")).status).toBe(401);
    expect((await link(c)).status).toBe(200);
    expect(await me(c)).toBe("Tomás");
    expect((await c.get("/api/patio/estado")).body).toEqual({ email: null });

    const again = new TestClient(app());
    expect((await enter(again, "p-1", { query: "?volver=/vender?x=1" })).to).toBe("/vender?x=1");
    expect(await me(again)).toBe("Tomás");
    // La contraseña de siempre sigue andando.
    expect(await me(await withPassword(app(), ref.t.db, "tomas"))).toBe("Tomás");
    const log = await ref.t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "member.patio_linked"));
    expect(log).toHaveLength(1);
    expect(log[0]?.memberId).toBe(memberId("tomas"));
  });

  it("a quien está cargado con ese email confirmado lo reconoce solo, aunque no tuviera cuenta", async () => {
    const c = new TestClient(app());
    expect(
      (await enter(c, "p-j", { claims: { ...julian.claims, email_verified: false } })).to,
    ).toBe("/?patio=unir");
    expect((await enter(c, "p-j", julian)).to).toBe("/");
    expect(await me(c)).toBe("Julián");
    // Otra cuenta con el mismo email no se queda con la persona ya unida.
    const other = new TestClient(app());
    expect((await enter(other, "p-otro", julian)).to).toBe("/?patio=unir");
    expect(await me(other)).toBeNull();
  });

  it("no pisa la cuenta de otro ni une dos personas a la misma", async () => {
    const c = new TestClient(app());
    await enter(c, "p-1");
    await link(c);
    const other = new TestClient(app());
    expect((await enter(other, "p-2", { query: "?volver=/caja?a=1" })).to).toBe(
      "/caja?a=1&patio=unir",
    );
    expect((await link(other)).status).toBe(409);
    // p-1 intenta unir también a Lucía: ya es Tomás.
    const [lucia] = await ref.t.db
      .select()
      .from(members)
      .where(eq(members.id, memberId("lucia")));
    expect(lucia?.patioSub).toBeNull();
    expect((await link(other, "lucia", "lucia2026")).status).toBe(200);
    expect(await me(other)).toBe("Lucía");
  });

  it("rechaza vueltas que no empezaron acá, de otro emisor o vencidas", async () => {
    const c = new TestClient(app());
    expect((await enter(c, "p-1", { back: { state: "otro" } })).to).toBe("/?patio=vencido");
    expect((await enter(c, "p-1", { back: { iss: "https://otro.example" } })).to).toBe(
      "/?patio=error",
    );
    for (const claims of [{ aud: "notas" }, { nonce: "otro" }, { iss: "x" }, { exp: 1 }])
      expect((await enter(c, "p-1", { claims })).to).toBe("/?patio=error");
    expect((await new TestClient(app()).get("/api/patio/callback?code=a&state=b")).location).toBe(
      "/?patio=vencido",
    );
    expect((await link(c)).status).toBe(409);
    expect(await me(c)).toBeNull();
  });

  it("vuelve solo a pantallas de la app y en la Mac pide la clave", async () => {
    const c = new TestClient(app());
    await enter(c, "p-1");
    await link(c);
    for (const bad of ["//malo.example", "https://malo.example", "/\\malo.example", "/api/me"])
      expect(
        (await enter(c, "p-1", { query: `?otra=1&volver=${encodeURIComponent(bad)}` })).to,
      ).toBe("/");
    expect((await enter(c, "p-1", { query: "?otra=1" })).url.searchParams.get("prompt")).toBe(
      "login",
    );
  });

  it("no deja probar contraseñas sin fin", async () => {
    const c = new TestClient(app());
    await enter(c, "p-1");
    for (let i = 0; i < 5; i++) expect((await link(c, "tomas", "mala")).status).toBe(401);
    expect((await link(c)).status).toBe(429);
  });

  it("alguien desactivado no entra", async () => {
    const c = new TestClient(app());
    await enter(c, "p-1");
    await link(c);
    await ref.t.db
      .update(members)
      .set({ active: false })
      .where(eq(members.id, memberId("tomas")));
    const again = new TestClient(app());
    expect((await enter(again, "p-1")).to).toBe("/?patio=inactivo");
    expect(await me(again)).toBeNull();
    expect(await me(c)).toBeNull();
  });

  it("en una instalación nueva, primero se crea la cuenta del dueño", async () => {
    await ref.t.reset();
    const c = new TestClient(app());
    expect((await enter(c, "p-1")).to).toBe("/?patio=sin-dueno");
    expect((await c.signUp("carlos@laesquina.example", "contraseña-larga", "Carlos")).status).toBe(
      200,
    );
  });

  it("con Patio prendido nadie se registra con el email de un invitado", async () => {
    const c = new TestClient(app());
    expect((await c.signUp("julian@laesquina.example", "contraseña-larga", "X")).status).toBe(403);
  });

  it("apagado no ofrece nada y la sesión de Patio no se abre desde afuera", async () => {
    const off = new TestClient(createApp({ db: ref.t.db, auth: TEST_AUTH, patio: null }));
    expect((await off.get("/api/login/options")).body).toEqual({ pin: false, patio: false });
    expect((await off.get("/api/patio/login")).location).toBe("/?patio=error");
    expect((await off.post("/api/patio/salida")).status).toBe(404);
    const on = new TestClient(app());
    expect((await on.get("/api/login/options")).body).toEqual({ pin: false, patio: true });
    for (const path of ["open-patio-session", "openPatioSession"])
      expect((await on.post(`/api/auth/${path}`, { userId: "x", patioSid: "" })).status).toBe(404);
  });
});

describe("cerrar", () => {
  it("el dueño desune la cuenta y se corta lo que había abierto", async () => {
    const tomas = new TestClient(app());
    await enter(tomas, "p-1");
    await link(tomas);
    expect((await tomas.delete(`/api/members/${memberId("tomas")}/patio`)).status).toBe(403);
    const withPass = await withPassword(app(), ref.t.db, "tomas");

    const carlos = new TestClient(app());
    expect((await enter(carlos, "p-c", { claims: { email: "carlos@laesquina.example" } })).to).toBe(
      "/",
    );
    const list = (await carlos.get("/api/members")).body as { name: string; patio: boolean }[];
    expect(list.find((m) => m.name === "Tomás")?.patio).toBe(true);
    expect(JSON.stringify(list)).not.toContain("p-1");

    expect((await carlos.delete(`/api/members/${memberId("tomas")}/patio`)).status).toBe(200);
    expect((await carlos.delete(`/api/members/${memberId("tomas")}/patio`)).status).toBe(404);
    expect(await me(tomas)).toBeNull();
    expect(await me(withPass)).toBe("Tomás");
    expect((await enter(tomas, "p-1")).to).toBe("/?patio=unir");
  });

  it("el aviso de Patio corta esa sesión; sin sid, todas las de la cuenta", async () => {
    const { publicKey, privateKey } = await generateKeyPair("EdDSA");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "EdDSA" };
    const sign = (claims: object, change: { typ?: string; aud?: string } = {}) =>
      new SignJWT({
        events: { "http://schemas.openid.net/event/backchannel-logout": {} },
        ...claims,
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1", typ: change.typ ?? "logout+jwt" })
        .setIssuer(ISSUER)
        .setAudience(change.aud ?? "finquita")
        .setIssuedAt()
        .setExpirationTime("2m")
        .sign(privateKey);
    const a = app();
    const one = new TestClient(a);
    await enter(one, "p-1");
    await link(one);
    const two = new TestClient(a);
    await enter(two, "p-1", { claims: { sid: "s-2" } });
    const noSid = new TestClient(a);
    await enter(noSid, "p-1", { claims: { sid: undefined } });
    const withPass = await withPassword(a, ref.t.db, "tomas");
    const sids = (await ref.t.db.select({ s: authSession.patioSid }).from(authSession)).map(
      (r) => r.s,
    );
    expect(sids.sort()).toEqual(["", "s-2", "s-p-1", null].sort());

    vi.stubGlobal("fetch", async () => Response.json({ keys: [jwk] }));
    const notify = async (token: string) =>
      (await new TestClient(a).form("/api/patio/salida", { logout_token: token }, ISSUER)).status;
    expect(await notify("cualquiera")).toBe(400);
    expect(await notify(await sign({ sid: "s-2" }, { typ: "JWT" }))).toBe(400);
    expect(await notify(await sign({ sid: "s-2" }, { aud: "notas" }))).toBe(400);
    expect(await notify(await sign({ sid: "s-2", nonce: "n" }))).toBe(400);
    expect(await me(two)).toBe("Tomás");

    expect(await notify(await sign({ sid: "s-2" }))).toBe(200);
    expect(await me(two)).toBeNull();
    expect(await me(one)).toBe("Tomás");
    expect(await notify(await sign({ sub: "p-1" }))).toBe(200);
    expect(await me(one)).toBeNull();
    expect(await me(noSid)).toBeNull();
    expect(await me(withPass)).toBe("Tomás");
  });
});
