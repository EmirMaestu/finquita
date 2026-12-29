import {
  ALERT_KINDS,
  ALL_PERMISSIONS,
  BUSINESS_KINDS,
  DEFAULT_SETTINGS,
  effectiveGrant,
  newId,
  PERMISSIONS,
  type Permission,
  PROVINCES,
  pinByRole,
  plainText,
  type SettingsMap,
  validScalePrefix,
  writeCsv,
} from "@mostrador/shared";
import { and, asc, eq, isNull, max } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { requireActor } from "../auth/actor";
import { MIN_PASSWORD, setMemberPassword, USERNAME_RE } from "../auth/password";
import { unlinkPatio } from "../auth/patio";
import { requireFull } from "../auth/permissions";
import { hashPin, pinInUse } from "../auth/pin";
import {
  barcodes,
  businesses,
  categories,
  customers,
  memberPermissions,
  members,
  products,
  registers,
  settings,
  suppliers,
} from "../db/schema/index";
import { auditFrom, diff } from "../lib/audit";
import { ApiError, conflict, notFound } from "../lib/errors";
import { pinEnabled } from "../lib/features";
import { validate, validationError } from "../lib/validate";

export const settingsRoutes = new Hono<AppEnv>();
const owner = requireFull("settings");

const roles = z.enum(["owner", "manager", "cashier", "stocker"]);
const methodPatch = z
  .object({
    enabled: z.boolean(),
    surchargeBp: z.number().int().min(-5000).max(5000),
    feeBp: z.number().int().min(0).max(2000),
  })
  .partial();

/** Lo que se puede cambiar en cada sección (siempre parcial: se mezcla con lo guardado). */
const SCHEMAS = {
  features: z
    .object({
      pin: z.boolean(),
      removeReason: z.boolean(),
      priceLists: z.boolean(),
      variants: z.boolean(),
      promotions: z.boolean(),
      lots: z.boolean(),
      counts: z.boolean(),
      multiRegister: z.boolean(),
    })
    .partial(),
  pricing: z
    .object({
      roundingCents: z.union([z.literal(100), z.literal(1000), z.literal(5000), z.literal(10000)]),
      defaultMarginBp: z.number().int().min(0).max(50000),
      minMarginBp: z.number().int().min(0).max(50000),
      discountCapBp: z.number().int().min(0).max(10000),
      sellWithoutStock: z.enum(["warn", "pin"]),
      recalcOnListChange: z.boolean(),
      weighedRoundingCents: z.union([
        z.literal(0),
        z.literal(1000),
        z.literal(5000),
        z.literal(10000),
      ]),
      reserveDays: z.number().int().min(0).max(30),
    })
    .partial(),
  payments: z
    .object({
      methods: z
        .object({
          cash: methodPatch,
          debit: methodPatch,
          credit: methodPatch,
          transfer: methodPatch,
          qr: methodPatch,
          account: methodPatch,
        })
        .partial(),
      alias: z.string().max(60),
      cvu: z.string().regex(/^\d{0,22}$/, "El CVU tiene 22 números"),
      qrImage: z.string().max(400_000).startsWith("data:image/").nullable(),
    })
    .partial(),
  tickets: z
    .object({
      printer: z.boolean(),
      width: z.union([z.literal(58), z.literal(80)]),
      header: z.string().max(200),
      footer: z.string().max(200),
      autoPrint: z.boolean(),
      copies: z.number().int().min(1).max(3),
      showCustomerBalance: z.boolean(),
    })
    .partial(),
  catalog: z
    .object({
      enabled: z.boolean(),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(
          /^([a-z0-9][a-z0-9-]{1,58}[a-z0-9])?$/,
          "La dirección va en minúsculas, con números y guiones",
        ),
      categoryIds: z.array(z.uuid()).max(200),
      whatsapp: z.string().max(30),
      welcome: z.string().max(300),
    })
    .partial(),
  scale: z
    .object({
      serial: z.boolean(),
      baudRate: z.union([
        z.literal(1200),
        z.literal(2400),
        z.literal(4800),
        z.literal(9600),
        z.literal(19200),
        z.literal(38400),
      ]),
      command: z.string().max(10),
      labels: z
        .object({
          enabled: z.boolean(),
          prefixes: z
            .array(
              z
                .string()
                .refine(
                  validScalePrefix,
                  "Los prefijos van de 21 a 29 (el 20 es de los códigos internos)",
                ),
            )
            .min(1)
            .max(9),
          pluDigits: z.union([z.literal(4), z.literal(5), z.literal(6)]),
          value: z.enum(["weight", "price"]),
          priceDecimals: z.union([z.literal(0), z.literal(2)]),
        })
        .partial(),
    })
    .partial(),
  alerts: z.partialRecord(
    z.enum(ALERT_KINDS),
    z.object({ app: z.array(roles), push: z.array(roles) }),
  ),
  cash: z
    .object({
      blindCount: z.boolean(),
      denominations: z.array(z.number().int().positive().max(100_000)).min(1).max(20),
    })
    .partial(),
  invoicing: z.object({ notifyWhenReady: z.boolean() }).partial(),
} satisfies Record<keyof SettingsMap, z.ZodType>;

type Key = keyof typeof SCHEMAS;

function merge<T>(base: T, patch: unknown): T {
  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    !base ||
    typeof base !== "object" ||
    Array.isArray(base)
  )
    return (patch ?? base) as T;
  const out = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) out[k] = merge(out[k], v);
  return out as T;
}

export async function currentSettings(db: AppEnv["Variables"]["db"]): Promise<SettingsMap> {
  const rows = await db.select().from(settings);
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows)
    if (r.key in out)
      (out as Record<string, unknown>)[r.key] = merge(
        (out as Record<string, unknown>)[r.key],
        r.value,
      );
  return out;
}

/** Todas las secciones, con los valores por defecto para lo que falte. */
settingsRoutes.get("/settings", requireActor(), owner, async (c) =>
  c.json(await currentSettings(c.get("db"))),
);

/** Cambiar una sección. Los cambios quedan en Actividad. */
settingsRoutes.put("/settings/:key", requireActor(), owner, async (c) => {
  const key = c.req.param("key") as Key;
  const schema = SCHEMAS[key];
  if (!schema) throw notFound("Esa sección no existe.");
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw validationError(parsed.error);
  const db = c.get("db");
  const before = (await currentSettings(db))[key];
  const after = merge(before, parsed.data);
  if (
    key === "payments" &&
    !Object.values((after as SettingsMap["payments"]).methods).some((m) => m.enabled)
  ) {
    throw conflict("Dejá al menos un medio de pago activo.");
  }
  await db
    .insert(settings)
    .values({ key, value: after })
    .onConflictDoUpdate({ target: settings.key, set: { value: after, updatedAt: new Date() } });
  await auditFrom(c, db, {
    action: `settings.${key}`,
    entityType: "settings",
    entityId: key,
    ...diff(before as never, after as never),
  });
  return c.json(after);
});

// ── Negocio ─────────────────────────────────────────────────────────────────

const businessBody = z
  .object({
    name: z.string().min(1).max(80),
    address: z.string().max(120).nullable(),
    city: z.string().max(80).nullable(),
    province: z.enum(PROVINCES).nullable(),
    kind: z.enum(BUSINESS_KINDS.map((k) => k.id) as [string, ...string[]]).nullable(),
    cuit: z
      .string()
      .regex(/^\d{2}-?\d{8}-?\d$/, "El CUIT tiene 11 números: 20-12345678-9")
      .nullable(),
    taxCondition: z.enum(["monotributo", "responsable_inscripto"]).nullable(),
    hours: z.string().max(120).nullable(),
    logoUrl: z.string().max(400_000).nullable(),
  })
  .partial();

settingsRoutes.get("/business", requireActor(), async (c) => {
  const [b] = await c.get("db").select().from(businesses).limit(1);
  return c.json(b ?? null);
});

settingsRoutes.patch(
  "/business",
  requireActor(),
  owner,
  validate("json", businessBody),
  async (c) => {
    const db = c.get("db");
    const [b] = await db.select().from(businesses).limit(1);
    if (!b) throw notFound("Todavía no hay negocio cargado.");
    const [after] = await db
      .update(businesses)
      .set({ ...c.req.valid("json"), updatedAt: new Date() })
      .where(eq(businesses.id, b.id))
      .returning();
    await auditFrom(c, db, {
      action: "business.updated",
      entityType: "business",
      entityId: b.id,
      ...diff(b as never, after as never),
    });
    return c.json(after);
  },
);

// ── Usuarios ────────────────────────────────────────────────────────────────

settingsRoutes.get("/members", requireActor(), owner, async (c) => {
  const db = c.get("db");
  const rows = await db.select().from(members).orderBy(asc(members.name));
  const overrides = await db.select().from(memberPermissions);
  return c.json(
    rows.map((m) => ({
      id: m.id,
      name: m.name,
      nickname: m.nickname,
      role: m.role,
      email: m.email,
      username: m.username,
      phone: m.phone,
      active: m.active,
      hasPin: !!m.pinHash,
      hasAccount: !!m.authUserId,
      patio: !!m.patioSub,
      overrides: Object.fromEntries(
        overrides.filter((o) => o.memberId === m.id).map((o) => [o.permission, o.value]),
      ),
    })),
  );
});

const PIN_RE = /^\d{4,6}$/;
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_RE, "El usuario va en minúsculas, sin espacios, de 3 a 30 letras o números");
const password = z
  .string()
  .min(MIN_PASSWORD, `La contraseña tiene que tener al menos ${MIN_PASSWORD} caracteres`)
  .max(200);
const memberFields = z.object({
  name: plainText(60),
  nickname: plainText(30, 0).nullable().optional(),
  role: roles,
  email: z.email().nullable().optional(),
  /** Para entrar sin email (cajero y repositor). */
  username: username.nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  pin: z.string().regex(PIN_RE, "El PIN tiene que tener de 4 a 6 números").optional(),
  /** Con el PIN apagado, el dueño le pone la contraseña al cargarla. */
  password: password.optional(),
});

async function usernameTaken(db: AppEnv["Variables"]["db"], name: string, except?: string) {
  const [dup] = await db.select({ id: members.id }).from(members).where(eq(members.username, name));
  return !!dup && dup.id !== except;
}

/** Invitar: el dueño carga a la persona; si es encargado (o dueño) con email, crea su cuenta desde el ingreso. */
settingsRoutes.post(
  "/members",
  requireActor(),
  owner,
  validate("json", memberFields),
  async (c) => {
    const b = c.req.valid("json");
    const db = c.get("db");
    if ((b.role === "owner" || b.role === "manager") && !b.email)
      throw new ApiError(
        400,
        "validation",
        "El encargado entra con su email: cargalo para invitarlo.",
      );
    if (b.email) {
      const [dup] = await db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.email, b.email.toLowerCase()));
      if (dup) throw conflict("Ya hay alguien con ese email.");
    }
    if (b.pin && (await pinInUse(db, b.pin)))
      throw new ApiError(400, "validation", "Ese PIN no se puede usar: elegí otro.");
    if (b.username && (await usernameTaken(db, b.username)))
      throw conflict("Ya hay alguien con ese usuario.");
    // Nadie queda cargado sin forma de entrar: PIN si está prendido; si no, usuario y contraseña.
    if ((b.role === "cashier" || b.role === "stocker") && !b.pin) {
      if (await pinEnabled(db))
        throw new ApiError(
          400,
          "validation",
          "Cajeros y repositores entran con PIN: poné uno de 4 a 6 números.",
        );
      if (!b.password)
        throw new ApiError(400, "validation", "Poné un usuario y una contraseña para que entre.");
    }
    if (b.password && !b.email && !b.username)
      throw new ApiError(400, "validation", "Poné un usuario para que entre con su contraseña.");
    const id = newId();
    await db.insert(members).values({
      id,
      name: b.name,
      nickname: b.nickname ?? null,
      role: b.role,
      email: b.email?.toLowerCase() ?? null,
      username: b.username ?? null,
      phone: b.phone ?? null,
      pinHash: b.pin ? await hashPin(b.pin) : null,
    });
    if (b.password) {
      const [m] = await db.select().from(members).where(eq(members.id, id));
      if (m) await setMemberPassword(db, m, b.password);
    }
    await auditFrom(c, db, {
      action: "member.invited",
      entityType: "member",
      entityId: id,
      after: { name: b.name, role: b.role, email: b.email ?? null, username: b.username ?? null },
    });
    return c.json({ id }, 201);
  },
);

/** El dueño le pone o le cambia la contraseña a una persona (crea su cuenta si no tenía). */
settingsRoutes.put(
  "/members/:id/password",
  requireActor(),
  owner,
  validate("json", z.object({ password })),
  async (c) => {
    const id = c.req.param("id");
    const db = c.get("db");
    const [m] = await db.select().from(members).where(eq(members.id, id));
    if (!m) throw notFound("No encontramos a esa persona.");
    await setMemberPassword(db, m, c.req.valid("json").password);
    await auditFrom(c, db, { action: "member.password_set", entityType: "member", entityId: id });
    return c.json({ ok: true });
  },
);

/** Desunir su cuenta Patio (la unió con el usuario de otra persona, o cambió de cuenta). */
settingsRoutes.delete("/members/:id/patio", requireActor(), owner, async (c) => {
  const id = c.req.param("id");
  const db = c.get("db");
  if (!(await unlinkPatio(db, id))) throw notFound("No tiene una cuenta Patio unida.");
  await auditFrom(c, db, { action: "member.patio_unlinked", entityType: "member", entityId: id });
  return c.json({ ok: true });
});

settingsRoutes.patch(
  "/members/:id",
  requireActor(),
  owner,
  validate(
    "json",
    memberFields
      .omit({ pin: true, password: true })
      .partial()
      .extend({ active: z.boolean().optional() }),
  ),
  async (c) => {
    const id = c.req.param("id");
    const db = c.get("db");
    const b = c.req.valid("json");
    const [before] = await db.select().from(members).where(eq(members.id, id));
    if (!before) throw notFound("No encontramos a esa persona.");
    if (b.username && (await usernameTaken(db, b.username, id)))
      throw conflict("Ya hay alguien con ese usuario.");
    // El usuario de quien ya tiene cuenta sin email es su forma de entrar: se cambia con ella.
    if (
      b.username !== undefined &&
      before.authUserId &&
      !before.email &&
      b.username !== before.username
    )
      throw conflict("Para cambiarle el usuario, cargala de nuevo con el usuario nuevo.");
    // Siempre queda un dueño activo.
    if (before.role === "owner" && (b.active === false || (b.role && b.role !== "owner"))) {
      const owners = await db
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.role, "owner"), eq(members.active, true)));
      if (owners.length <= 1) throw conflict("Tiene que quedar al menos un dueño activo.");
    }
    const [after] = await db
      .update(members)
      .set({
        ...b,
        ...(b.email !== undefined ? { email: b.email?.toLowerCase() ?? null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(members.id, id))
      .returning();
    await auditFrom(c, db, {
      action: b.active === false ? "member.deactivated" : "member.updated",
      entityType: "member",
      entityId: id,
      ...diff(
        {
          name: before.name,
          role: before.role,
          active: before.active,
          email: before.email,
          username: before.username,
        },
        {
          name: after?.name,
          role: after?.role,
          active: after?.active,
          email: after?.email,
          username: after?.username,
        },
      ),
    });
    return c.json({ ok: true });
  },
);

const permsBody = z.partialRecord(
  z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]),
  z.enum(["allow", "deny", "pin"]).nullable(),
);

/** Permisos finos: prenden o apagan lo que da el rol (null vuelve a lo del rol). */
settingsRoutes.put(
  "/members/:id/permissions",
  requireActor(),
  owner,
  validate("json", permsBody),
  async (c) => {
    const id = c.req.param("id");
    const db = c.get("db");
    const [m] = await db.select().from(members).where(eq(members.id, id));
    if (!m) throw notFound("No encontramos a esa persona.");
    const b = c.req.valid("json");
    const before = Object.fromEntries(
      (await db.select().from(memberPermissions).where(eq(memberPermissions.memberId, id))).map(
        (o) => [o.permission, o.value],
      ),
    );
    for (const [perm, value] of Object.entries(b) as [
      Permission,
      "allow" | "deny" | "pin" | null,
    ][]) {
      // Lo que pide PIN por el rol también se puede quitar a una persona (spec-cambios C1).
      const optional = PERMISSIONS[perm].optional ?? [];
      if (
        value &&
        !optional.includes(m.role) &&
        !pinByRole(m.role, perm) &&
        value !== effectiveGrant(m.role, perm, {})
      ) {
        throw new ApiError(
          400,
          "not_optional",
          `"${PERMISSIONS[perm].label}" no se puede cambiar para este rol.`,
        );
      }
      if (value === null)
        await db
          .delete(memberPermissions)
          .where(and(eq(memberPermissions.memberId, id), eq(memberPermissions.permission, perm)));
      else
        await db
          .insert(memberPermissions)
          .values({ memberId: id, permission: perm, value })
          .onConflictDoUpdate({
            target: [memberPermissions.memberId, memberPermissions.permission],
            set: { value, updatedAt: new Date() },
          });
    }
    await auditFrom(c, db, {
      action: "member.permissions",
      entityType: "member",
      entityId: id,
      before,
      after: b,
    });
    return c.json({ ok: true });
  },
);

// ── Cajas ───────────────────────────────────────────────────────────────────

const registerBody = z
  .object({
    name: z.string().min(1).max(40),
    suggestedFloatCents: z.number().int().min(0),
    toleranceCents: z.number().int().min(0),
    active: z.boolean(),
  })
  .partial();

settingsRoutes.post(
  "/registers",
  requireActor(),
  owner,
  validate("json", registerBody.required({ name: true })),
  async (c) => {
    const db = c.get("db");
    const [{ n } = { n: 0 }] = await db.select({ n: max(registers.number) }).from(registers);
    const id = newId();
    await db.insert(registers).values({ id, number: (n ?? 0) + 1, ...c.req.valid("json") });
    await auditFrom(c, db, {
      action: "register.created",
      entityType: "register",
      entityId: id,
      after: c.req.valid("json"),
    });
    return c.json({ id }, 201);
  },
);

settingsRoutes.patch(
  "/registers/:id",
  requireActor(),
  owner,
  validate("json", registerBody),
  async (c) => {
    const id = c.req.param("id");
    const db = c.get("db");
    const [before] = await db.select().from(registers).where(eq(registers.id, id));
    if (!before) throw notFound("Esa caja no existe.");
    const [after] = await db
      .update(registers)
      .set({ ...c.req.valid("json"), updatedAt: new Date() })
      .where(eq(registers.id, id))
      .returning();
    await auditFrom(c, db, {
      action: "register.updated",
      entityType: "register",
      entityId: id,
      ...diff(before as never, after as never),
    });
    return c.json(after);
  },
);

// ── Datos: exportar ────────────────────────────────────────────────────────

/** Exportar productos, clientes o proveedores a CSV (se abre con Excel). */
settingsRoutes.get("/export/:entity", requireActor(), owner, async (c) => {
  const entity = c.req.param("entity");
  const db = c.get("db");
  let rows: (string | number | null)[][];
  if (entity === "products.csv") {
    const ps = await db
      .select()
      .from(products)
      .where(isNull(products.deletedAt))
      .orderBy(asc(products.name));
    const codes = await db.select().from(barcodes);
    const cats = await db.select().from(categories);
    rows = [
      [
        "nombre",
        "codigo",
        "codigo_interno",
        "categoria",
        "costo",
        "precio",
        "stock",
        "minimo",
        "unidad",
      ],
    ];
    for (const p of ps)
      rows.push([
        p.name,
        codes.find((b) => b.productId === p.id)?.code ?? "",
        p.internalCode ?? "",
        cats.find((x) => x.id === p.categoryId)?.name ?? "",
        p.costCents != null ? p.costCents / 100 : null,
        p.priceCents / 100,
        p.stockQty,
        p.minStock ?? null,
        p.saleUnit,
      ]);
  } else if (entity === "customers.csv") {
    const cs = await db
      .select()
      .from(customers)
      .where(isNull(customers.deletedAt))
      .orderBy(asc(customers.name));
    rows = [["nombre", "apodo", "telefono", "direccion", "dni", "limite", "saldo"]];
    for (const x of cs)
      rows.push([
        x.name,
        x.nickname,
        x.phone,
        x.address,
        x.dni,
        x.creditLimitCents / 100,
        x.balanceCents / 100,
      ]);
  } else if (entity === "suppliers.csv") {
    const ss = await db
      .select()
      .from(suppliers)
      .where(isNull(suppliers.deletedAt))
      .orderBy(asc(suppliers.name));
    rows = [["nombre", "rubro", "contacto", "whatsapp", "email", "cuit"]];
    for (const s of ss) rows.push([s.name, s.category, s.contactName, s.whatsapp, s.email, s.cuit]);
  } else throw notFound("No se puede exportar eso.");

  return c.body(writeCsv(rows), 200, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="${entity}"`,
  });
});
