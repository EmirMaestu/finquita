import {
  BUSINESS_KINDS,
  businessKind,
  newId,
  type Onboarding,
  PROVINCES,
  plainText,
} from "@mostrador/shared";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { requireActor } from "../auth/actor";
import { requireFull } from "../auth/permissions";
import {
  businesses,
  categories,
  members,
  products,
  registers,
  sales,
  settings,
  shifts,
  suppliers,
} from "../db/schema/index";
import { auditFrom } from "../lib/audit";
import { conflict } from "../lib/errors";
import { validate } from "../lib/validate";

export const setupRoutes = new Hono<AppEnv>();

const count = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;

/** Primeros pasos: qué falta para arrancar (la checklist de Inicio, con barra de progreso). */
setupRoutes.get("/setup/status", requireActor(), requireFull("settings"), async (c) => {
  const db = c.get("db");
  const n = sql<number>`count(*)::int`;
  const [business] = await db.select().from(businesses).limit(1);
  const [pay] = await db.select().from(settings).where(eq(settings.key, "payments"));
  const [onb] = await db.select().from(settings).where(eq(settings.key, "onboarding"));
  const steps = [
    {
      key: "business",
      done: !!business,
      title: "Cargá los datos del negocio",
      action: "Cargar los datos del negocio",
      path: "/ajustes/negocio",
    },
    {
      key: "products",
      done: (await count(db.select({ n }).from(products).where(isNull(products.deletedAt)))) > 0,
      title: "Cargá tus productos",
      detail: "Con Excel, escaneando en Modo carga o directamente vendiendo",
      action: "Cargar productos",
      path: "/productos",
    },
    {
      key: "payments",
      done: !!pay,
      title: "Configurá medios de pago",
      detail:
        "Crédito viene con 10 % de recargo: revisalo. Recargos, alias y CVU para transferencias",
      action: "Configurar medios de pago",
      path: "/ajustes/medios",
    },
    {
      key: "team",
      done: (await count(db.select({ n }).from(members).where(eq(members.active, true)))) > 1,
      title: "Sumá a tu equipo",
      detail: "Invitá a cada persona y asignale su PIN",
      action: "Invitar al equipo",
      path: "/ajustes/usuarios",
    },
    {
      key: "suppliers",
      done: (await count(db.select({ n }).from(suppliers).where(isNull(suppliers.deletedAt)))) > 0,
      title: "Agregá a tus proveedores",
      action: "Cargar proveedores",
      path: "/compras/proveedores",
    },
    {
      key: "whatsapp",
      done:
        (await count(
          db
            .select({ n })
            .from(suppliers)
            .where(and(isNull(suppliers.deletedAt), isNotNull(suppliers.whatsapp))),
        )) > 0,
      title: "Cargá el WhatsApp de tus proveedores",
      detail: "Los pedidos salen con un botón que abre el chat",
      action: "Cargar sus WhatsApp",
      path: "/compras/proveedores",
    },
    {
      key: "first_shift",
      done: (await count(db.select({ n }).from(shifts))) > 0,
      title: "Abrí la primera caja",
      action: "Abrir caja",
      path: "/caja",
    },
  ];
  const hasSales = (await count(db.select({ n }).from(sales))) > 0;
  return c.json({
    steps,
    done: steps.filter((s) => s.done).length,
    total: steps.length,
    hasSales,
    dismissed: (onb?.value as Onboarding | undefined)?.dismissed === true,
    // La bienvenida: tutorial, videos u omitir (null: todavía no eligió).
    welcome: (onb?.value as Onboarding | undefined)?.welcome ?? null,
    businessKind: business?.kind ?? null,
  });
});

const businessBody = z.object({
  name: plainText(80),
  address: plainText(120, 0).nullable().optional(),
  city: plainText(80, 0).nullable().optional(),
  province: z.enum(PROVINCES).nullable().optional(),
  kind: z
    .enum(BUSINESS_KINDS.map((k) => k.id) as [string, ...string[]])
    .nullable()
    .optional(),
  taxCondition: z.enum(["monotributo", "responsable_inscripto"]).nullable().optional(),
});

/** Primer uso: datos del negocio y la Caja 1. Solo si todavía no hay negocio. */
setupRoutes.post(
  "/setup/business",
  requireActor(),
  requireFull("settings"),
  validate("json", businessBody),
  async (c) => {
    const db = c.get("db");
    const b = c.req.valid("json");
    const id = await db.transaction(async (tx) => {
      const [exists] = await tx.select({ id: businesses.id }).from(businesses).limit(1);
      if (exists) throw conflict("El negocio ya está cargado: cambialo desde Ajustes.");
      const id = newId();
      await tx.insert(businesses).values({
        id,
        name: b.name.trim(),
        address: b.address ?? null,
        city: b.city ?? null,
        province: b.province ?? null,
        kind: b.kind ?? null,
        taxCondition: b.taxCondition ?? null,
      });
      // Categorías sugeridas por rubro (solo si todavía no hay ninguna).
      const suggested = businessKind(b.kind)?.categories ?? [];
      const [anyCat] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(isNull(categories.deletedAt))
        .limit(1);
      if (suggested.length && !anyCat)
        await tx
          .insert(categories)
          .values(suggested.map((name, i) => ({ id: newId(), name, sort: i })));
      const [reg] = await tx.select({ id: registers.id }).from(registers).limit(1);
      if (!reg)
        await tx.insert(registers).values({
          id: newId(),
          name: "Caja 1",
          number: 1,
          suggestedFloatCents: 2_000_000,
          toleranceCents: 50_000,
        });
      return id;
    });
    await auditFrom(c, db, {
      action: "business.created",
      entityType: "business",
      entityId: id,
      after: b,
    });
    return c.json({ id }, 201);
  },
);

async function saveOnboarding(db: AppEnv["Variables"]["db"], patch: Onboarding) {
  const [cur] = await db.select().from(settings).where(eq(settings.key, "onboarding"));
  const value = { ...((cur?.value as Onboarding | undefined) ?? {}), ...patch };
  await db
    .insert(settings)
    .values({ key: "onboarding", value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** La bienvenida: tutorial interactivo en el negocio real, videos u omitir. */
setupRoutes.post(
  "/setup/welcome",
  requireActor(),
  requireFull("settings"),
  validate("json", z.object({ choice: z.enum(["tutorial", "videos", "skipped"]) })),
  async (c) => {
    await saveOnboarding(c.get("db"), { welcome: c.req.valid("json").choice });
    return c.json({ ok: true });
  },
);

/** Ocultar la checklist (el panel la reemplaza igual con la primera venta). */
setupRoutes.post("/setup/dismiss", requireActor(), requireFull("settings"), async (c) => {
  await saveOnboarding(c.get("db"), { dismissed: true });
  return c.json({ ok: true });
});
