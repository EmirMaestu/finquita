import {
  ALERT_KINDS,
  ALERT_LABEL,
  ALL_PERMISSIONS,
  type AlertKindCode,
  BUSINESS_KINDS,
  catalogSlug,
  formatDate,
  formatKg,
  formatTime,
  METHOD_LABEL,
  PERMISSIONS,
  type Permission,
  PROVINCES,
  parseMoney,
  pinByRole,
  type Role,
  type SettingsMap,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan, useMe, usePinEnabled } from "../../app/session";
import { ApiError, api, credentials, downloadFile } from "../../data/api";
import { connectScale, readScale, scaleSupported } from "../../scan/scale";
import { useScanner } from "../../scan/useScanner";
import { syncEngine } from "../../sync";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { cx } from "../../ui/cx";
import { SelectField, TextField, Toggle } from "../../ui/Field";
import { ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";
import { ImportCard, ResetCard } from "./DataImport";
import { PriceListsCard } from "./PriceListsCard";

const SECTIONS = [
  ["negocio", "Negocio", "Nombre, dirección, CUIT, condición fiscal y horario"],
  ["usuarios", "Usuarios", "Invitar, rol, usuario y contraseña, PIN, permisos finos y desactivar"],
  ["cajas", "Cajas", "Puestos de cobro, fondo, tolerancia, conteo ciego y billetes"],
  ["medios", "Medios de pago", "Activar, recargos, alias y CVU, QR y comisiones"],
  ["precios", "Precios y stock", "Redondeo, ganancia, descuentos y vender sin stock"],
  ["dispositivos", "Dispositivos", "Prueba de la pistola, impresora, planilla de códigos"],
  ["tickets", "Tickets", "Encabezado, pie, impresión automática y copias"],
  ["whatsapp", "WhatsApp", "Fase 2: el bot. Hoy, pedidos con enlace"],
  ["catalogo", "Catálogo", "Página pública con pedido por WhatsApp"],
  ["avisos", "Avisos", "Qué aviso le llega a cada rol, en la app y por push"],
  ["facturacion", "Facturación electrónica", "Próximamente"],
  ["datos", "Datos", "Importar, exportar y copias de seguridad"],
  ["actividad", "Actividad", "Quién cambió qué y cuándo"],
  ["funciones", "Funciones", "Modo simple: prendé lo que necesites"],
] as const;
type SectionId = (typeof SECTIONS)[number][0];

const ROLE_LABEL: Record<Role, string> = {
  owner: "Dueño",
  manager: "Encargado",
  cashier: "Cajero",
  stocker: "Repositor",
};
const pctText = (bp: number) => String(bp / 100).replace(".", ",");
const pctBp = (s: string) => Math.round((Number(s.replace(",", ".")) || 0) * 100);

function useSettingsServer() {
  return useQuery({
    queryKey: ["settings-server"],
    queryFn: () => api<SettingsMap>("/api/settings"),
  });
}

function useSave<K extends keyof SettingsMap>(key: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: unknown) =>
      api<SettingsMap[K]>(`/api/settings/${key}`, { method: "PUT", body: patch }),
    onSuccess: async () => {
      toast({ text: "Guardado" });
      await qc.invalidateQueries({ queryKey: ["settings-server"] });
      // El PIN cambia lo que puede hacer cada uno y cómo se entra.
      if (key === "features") {
        await qc.invalidateQueries({ queryKey: ["me"] });
        await qc.invalidateQueries({ queryKey: ["login-options"] });
      }
      // Que la copia local (lo que usan Vender y la Caja) se entere enseguida.
      void syncEngine().kick();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
}

function Card({
  title,
  children,
  footer,
}: {
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-card border border-borde bg-superficie p-4"
    >
      {title && <h3 className="m-0 text-base font-semibold">{title}</h3>}
      {children}
      {footer && <div className="flex flex-wrap gap-2 pt-1">{footer}</div>}
    </section>
  );
}

// ── Negocio ─────────────────────────────────────────────────────────────────

type Business = {
  name: string;
  kind?: string | null;
  province?: string | null;
  address: string | null;
  city: string | null;
  cuit: string | null;
  taxCondition: "monotributo" | "responsable_inscripto" | null;
  hours: string | null;
};

function BusinessSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["business"], queryFn: () => api<Business>("/api/business") });
  const [f, setF] = useState<Business | null>(null);
  useEffect(() => {
    if (q.data && !f) setF(q.data);
  }, [q.data, f]);
  const save = useMutation({
    mutationFn: () =>
      api("/api/business", { method: "PATCH", body: { ...f, cuit: f?.cuit || null } }),
    onSuccess: async () => {
      toast({ text: "Guardado" });
      await qc.invalidateQueries({ queryKey: ["business"] });
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  if (!f) return <SkeletonList rows={4} />;
  const set = (k: keyof Business) => (e: { target: { value: string } }) =>
    setF((x) => (x ? { ...x, [k]: e.target.value || null } : x));
  return (
    <Card footer={<Button onClick={() => save.mutate()}>Guardar</Button>}>
      <TextField label="Nombre" value={f.name} onChange={set("name")} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Rubro" value={f.kind ?? ""} onChange={set("kind")}>
          <option value="">Sin cargar</option>
          {BUSINESS_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </SelectField>
        <SelectField label="Provincia" value={f.province ?? ""} onChange={set("province")}>
          <option value="">Sin cargar</option>
          {PROVINCES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </SelectField>
        <TextField label="Dirección" value={f.address ?? ""} onChange={set("address")} />
        <TextField label="Localidad" value={f.city ?? ""} onChange={set("city")} />
        <TextField
          label="CUIT"
          value={f.cuit ?? ""}
          onChange={set("cuit")}
          placeholder="20-12345678-9"
        />
        <SelectField
          label="Condición fiscal"
          value={f.taxCondition ?? ""}
          onChange={set("taxCondition")}
        >
          <option value="">Sin cargar</option>
          <option value="monotributo">Monotributo</option>
          <option value="responsable_inscripto">Responsable inscripto</option>
        </SelectField>
      </div>
      <TextField
        label="Horario"
        value={f.hours ?? ""}
        onChange={set("hours")}
        placeholder="Lunes a sábado de 8 a 13 y de 17 a 22"
      />
    </Card>
  );
}

// ── Usuarios ────────────────────────────────────────────────────────────────

type Member = {
  id: string;
  name: string;
  role: Role;
  email: string | null;
  username: string | null;
  phone: string | null;
  active: boolean;
  hasPin: boolean;
  hasAccount: boolean;
  overrides: Partial<Record<Permission, "allow" | "deny" | "pin">>;
};

const EMPTY_MEMBER = {
  name: "",
  role: "cashier" as Role,
  email: "",
  username: "",
  password: "",
  phone: "",
  pin: "",
};

/** Lo que el rol hace por defecto, en palabras. */
function baseLabel(role: Role, p: Permission, pinOn: boolean): string {
  const base = PERMISSIONS[p].grants[role];
  if (base === "allow") return "sí";
  if (base === "pin") return pinOn ? "con PIN" : "sí, con aviso al dueño";
  return "no";
}

function UsersSection() {
  const qc = useQueryClient();
  const pinOn = usePinEnabled();
  const q = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/members") });
  const [f, setF] = useState(EMPTY_MEMBER);
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["members"] });
  const invite = useMutation({
    mutationFn: () =>
      api("/api/members", {
        body: {
          name: f.name.trim(),
          role: f.role,
          email: f.email || null,
          username: f.username.trim() || null,
          phone: f.phone || null,
          ...(f.password ? { password: f.password } : {}),
          ...(f.pin && pinOn ? { pin: f.pin } : {}),
        },
      }),
    onSuccess: async () => {
      toast({
        text: f.password
          ? "Listo: ya puede entrar con su usuario y contraseña"
          : f.email && (f.role === "manager" || f.role === "owner")
            ? "Listo: que cree su cuenta con ese email desde el ingreso"
            : pinOn
              ? "Listo: ya puede entrar con su PIN"
              : "Listo: ponele una contraseña para que pueda entrar",
      });
      setF(EMPTY_MEMBER);
      await refresh();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo invitar.", tone: "error" }),
  });
  const patch = useMutation({
    mutationFn: (a: { id: string; body: object }) =>
      api(`/api/members/${a.id}`, { method: "PATCH", body: a.body }),
    onSuccess: refresh,
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  const perms = useMutation({
    mutationFn: (a: { id: string; body: object }) =>
      api(`/api/members/${a.id}/permissions`, { method: "PUT", body: a.body }),
    onSuccess: refresh,
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  const pin = useMutation({
    mutationFn: (a: { id: string; pin: string }) =>
      api(`/api/members/${a.id}/pin`, { method: "PUT", body: { pin: a.pin } }),
    onSuccess: () => toast({ text: "PIN cambiado" }),
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo cambiar.", tone: "error" }),
  });
  const password = useMutation({
    mutationFn: (a: { id: string; password: string }) =>
      api(`/api/members/${a.id}/password`, { method: "PUT", body: { password: a.password } }),
    onSuccess: async () => {
      toast({ text: "Contraseña guardada" });
      await refresh();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo guardar.", tone: "error" }),
  });
  const fine = (role: Role) =>
    ALL_PERMISSIONS.filter((p) => PERMISSIONS[p].optional?.includes(role) || pinByRole(role, p));
  return (
    <div className="flex flex-col gap-4">
      <Card title="Equipo">
        {q.isPending ? (
          <SkeletonList rows={4} />
        ) : (
          <ul className="m-0 list-none p-0">
            {(q.data ?? []).map((m) => (
              <li key={m.id} className="border-t border-borde py-2 first:border-t-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 text-left"
                  onClick={() => setOpen(open === m.id ? null : m.id)}
                >
                  <span className={cx("flex-1", !m.active && "text-texto-apagado line-through")}>
                    <span className="font-semibold">{m.name}</span>
                    <span className="block text-xs text-texto-suave">
                      {[m.username && `Usuario: ${m.username}`, m.email, m.phone]
                        .filter(Boolean)
                        .join(" · ") || "Sin usuario ni email"}
                    </span>
                  </span>
                  <Chip>{ROLE_LABEL[m.role]}</Chip>
                  {pinOn && !m.hasPin && <Chip tone="alerta">Sin PIN</Chip>}
                  {!pinOn && !m.hasAccount && <Chip tone="alerta">Sin contraseña</Chip>}
                  <ChevronRight size={16} className="text-texto-suave" aria-hidden />
                </button>
                {open === m.id && (
                  <div className="mt-3 flex flex-col gap-3 rounded-lg bg-fondo p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <SelectField
                        label="Rol"
                        value={m.role}
                        onChange={(e) => patch.mutate({ id: m.id, body: { role: e.target.value } })}
                      >
                        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </SelectField>
                      <PasswordField
                        has={m.hasAccount}
                        onSave={(p) => password.mutate({ id: m.id, password: p })}
                      />
                      {pinOn && <PinField onSave={(p) => pin.mutate({ id: m.id, pin: p })} />}
                    </div>
                    <div className="text-xs font-semibold tracking-[.06em] text-texto-suave uppercase">
                      Permisos finos
                    </div>
                    {fine(m.role).map((p) => {
                      const base = PERMISSIONS[p].grants[m.role];
                      const value = m.overrides[p] ?? base;
                      // Lo que pide PIN (o va con aviso) se puede quitar: "Pedile a un encargado".
                      const on = base === "pin" ? value !== "deny" : value === "allow";
                      return (
                        <Toggle
                          key={p}
                          label={PERMISSIONS[p].label}
                          hint={`Por el rol: ${baseLabel(m.role, p, pinOn)}`}
                          checked={on}
                          onChange={(v) =>
                            perms.mutate({
                              id: m.id,
                              body: {
                                [p]:
                                  base === "pin"
                                    ? v
                                      ? null
                                      : "deny"
                                    : v === (base === "allow")
                                      ? null
                                      : v
                                        ? "allow"
                                        : "deny",
                              },
                            })
                          }
                        />
                      );
                    })}
                    {!fine(m.role).length && (
                      <div className="text-sm text-texto-suave">
                        Este rol no tiene permisos opcionales.
                      </div>
                    )}
                    <Button
                      variant={m.active ? "danger" : "secondary"}
                      className="self-start"
                      onClick={() => patch.mutate({ id: m.id, body: { active: !m.active } })}
                    >
                      {m.active ? "Desactivar" : "Volver a activar"}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card
        title="Invitar"
        footer={
          <Button disabled={!f.name.trim() || invite.isPending} onClick={() => invite.mutate()}>
            Invitar
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Nombre"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
          <SelectField
            label="Rol"
            value={f.role}
            onChange={(e) => setF({ ...f, role: e.target.value as Role })}
          >
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Email"
            type="email"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            hint="El encargado entra con su email: crea su cuenta desde el ingreso."
          />
          <TextField
            label="Usuario"
            autoCapitalize="none"
            value={f.username}
            onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().trim() })}
            hint="Para entrar sin email (cajero y repositor). Por ejemplo: lucia."
          />
          <TextField
            label="Contraseña"
            type="password"
            autoComplete="new-password"
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
            hint="Al menos 8 caracteres. La persona la puede cambiar después."
          />
          <TextField
            label="Teléfono"
            inputMode="tel"
            value={f.phone}
            onChange={(e) => setF({ ...f, phone: e.target.value })}
          />
          {pinOn && (
            <TextField
              label="PIN"
              inputMode="numeric"
              value={f.pin}
              onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              hint="De 4 a 6 números, para entrar en la Mac del mostrador."
            />
          )}
        </div>
      </Card>
    </div>
  );
}

function PasswordField({ has, onSave }: { has: boolean; onSave: (password: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex items-end gap-2">
      <TextField
        label={has ? "Contraseña nueva" : "Contraseña"}
        type="password"
        autoComplete="new-password"
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="flex-1"
      />
      <Button
        variant="secondary"
        disabled={v.length < 8}
        onClick={() => {
          onSave(v);
          setV("");
        }}
      >
        {has ? "Cambiar" : "Poner"}
      </Button>
    </div>
  );
}

function PinField({ onSave }: { onSave: (pin: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex items-end gap-2">
      <TextField
        label="PIN nuevo"
        inputMode="numeric"
        value={v}
        onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="flex-1"
      />
      <Button
        variant="secondary"
        disabled={v.length < 4}
        onClick={() => {
          onSave(v);
          setV("");
        }}
      >
        Cambiar
      </Button>
    </div>
  );
}

// ── Cajas ───────────────────────────────────────────────────────────────────

type Register = {
  id: string;
  name: string;
  number: number;
  suggestedFloatCents: number;
  toleranceCents: number;
  active: boolean;
};

function RegistersSection({ s }: { s: SettingsMap }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["registers"], queryFn: () => api<Register[]>("/api/registers") });
  const save = useSave("cash");
  const [denoms, setDenoms] = useState(s.cash.denominations.join(", "));
  const upd = useMutation({
    mutationFn: (a: { id: string; body: object }) =>
      api(`/api/registers/${a.id}`, { method: "PATCH", body: a.body }),
    onSuccess: async () => {
      toast({ text: "Guardado" });
      await qc.invalidateQueries({ queryKey: ["registers"] });
    },
  });
  const add = useMutation({
    mutationFn: () =>
      api("/api/registers", { body: { name: `Caja ${(q.data?.length ?? 0) + 1}` } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registers"] }),
  });
  return (
    <div className="flex flex-col gap-4">
      {(q.data ?? []).map((r) => (
        <Card key={r.id} title={r.name}>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label="Nombre"
              defaultValue={r.name}
              onBlur={(e) =>
                e.target.value !== r.name &&
                upd.mutate({ id: r.id, body: { name: e.target.value } })
              }
            />
            <TextField
              label="Fondo sugerido"
              inputMode="decimal"
              defaultValue={String(r.suggestedFloatCents / 100)}
              onBlur={(e) =>
                upd.mutate({
                  id: r.id,
                  body: { suggestedFloatCents: parseMoney(e.target.value) ?? 0 },
                })
              }
            />
            <TextField
              label="Tolerancia de diferencia"
              inputMode="decimal"
              defaultValue={String(r.toleranceCents / 100)}
              onBlur={(e) =>
                upd.mutate({ id: r.id, body: { toleranceCents: parseMoney(e.target.value) ?? 0 } })
              }
              hint="Más que esto, pide comentario y avisa al dueño."
            />
          </div>
        </Card>
      ))}
      {s.features.multiRegister ? (
        <Button variant="secondary" className="self-start" onClick={() => add.mutate()}>
          Agregar caja
        </Button>
      ) : (
        <p className="m-0 text-sm text-texto-suave">
          Para tener más de una caja, prendé "Varias cajas" en Funciones.
        </p>
      )}
      <Card
        title="Arqueo"
        footer={
          <Button
            onClick={() =>
              save.mutate({
                denominations: denoms
                  .split(/[,\s]+/)
                  .map(Number)
                  .filter((n) => n > 0),
              })
            }
          >
            Guardar billetes
          </Button>
        }
      >
        <Toggle
          label="Conteo ciego"
          hint="Al cerrar, se cuenta sin ver el esperado."
          checked={s.cash.blindCount}
          onChange={(v) => save.mutate({ blindCount: v })}
        />
        <TextField
          label="Billetes y monedas que se cuentan (en pesos)"
          value={denoms}
          onChange={(e) => setDenoms(e.target.value)}
        />
      </Card>
    </div>
  );
}

// ── Medios de pago ──────────────────────────────────────────────────────────

function PaymentsSection({ s }: { s: SettingsMap }) {
  const save = useSave("payments");
  const [alias, setAlias] = useState(s.payments.alias);
  const [cvu, setCvu] = useState(s.payments.cvu);
  const fileRef = useRef<HTMLInputElement>(null);
  const methods = Object.keys(s.payments.methods) as (keyof SettingsMap["payments"]["methods"])[];
  return (
    <div className="flex flex-col gap-4">
      {methods.map((m) => {
        const cfg = s.payments.methods[m];
        const label = m === "account" ? "Fiado" : METHOD_LABEL[m];
        return (
          <Card key={m} title={label}>
            <Toggle
              label={`Aceptar ${label.toLowerCase()}`}
              checked={cfg.enabled}
              onChange={(v) => save.mutate({ methods: { [m]: { enabled: v } } })}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label={`Recargo ${label} (%)`}
                inputMode="decimal"
                defaultValue={pctText(cfg.surchargeBp)}
                onBlur={(e) =>
                  pctBp(e.target.value) !== cfg.surchargeBp &&
                  save.mutate({ methods: { [m]: { surchargeBp: pctBp(e.target.value) } } })
                }
                hint="Negativo para descuento."
              />
              <TextField
                label={`Comisión ${label} (%)`}
                inputMode="decimal"
                defaultValue={pctText(cfg.feeBp)}
                onBlur={(e) =>
                  pctBp(e.target.value) !== cfg.feeBp &&
                  save.mutate({ methods: { [m]: { feeBp: pctBp(e.target.value) } } })
                }
                hint="Para rentabilidad y resultado."
              />
            </div>
          </Card>
        );
      })}
      <Card
        title="Transferencia y QR"
        footer={
          <Button onClick={() => save.mutate({ alias: alias.trim(), cvu: cvu.trim() })}>
            Guardar
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Alias" value={alias} onChange={(e) => setAlias(e.target.value)} />
          <TextField
            label="CVU"
            inputMode="numeric"
            value={cvu}
            onChange={(e) => setCvu(e.target.value.replace(/\D/g, "").slice(0, 22))}
          />
        </div>
        <div className="flex items-center gap-3">
          {s.payments.qrImage ? (
            <img
              src={s.payments.qrImage}
              alt="QR del local"
              className="size-20 rounded-lg border border-borde"
            />
          ) : (
            <span className="text-sm text-texto-suave">Sin imagen del QR</span>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Imagen del QR"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = new FileReader();
              r.onload = () => save.mutate({ qrImage: String(r.result) });
              r.readAsDataURL(f);
            }}
          />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            Subir imagen del QR
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ── Precios y stock ─────────────────────────────────────────────────────────

function PricingSection({ s }: { s: SettingsMap }) {
  const save = useSave("pricing");
  const p = s.pricing;
  const blurPct =
    (k: "defaultMarginBp" | "minMarginBp" | "discountCapBp") =>
    (e: { target: { value: string } }) =>
      pctBp(e.target.value) !== p[k] && save.mutate({ [k]: pctBp(e.target.value) });
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Redondeo del precio"
            value={String(p.roundingCents)}
            onChange={(e) => save.mutate({ roundingCents: Number(e.target.value) })}
          >
            <option value="100">A $ 1</option>
            <option value="1000">A $ 10</option>
            <option value="5000">A $ 50</option>
            <option value="10000">A $ 100</option>
          </SelectField>
          <TextField
            label="Ganancia por defecto (%)"
            inputMode="decimal"
            defaultValue={pctText(p.defaultMarginBp)}
            onBlur={blurPct("defaultMarginBp")}
            hint="Cada categoría puede tener la suya."
          />
          <TextField
            label="Ganancia mínima de alerta (%)"
            inputMode="decimal"
            defaultValue={pctText(p.minMarginBp)}
            onBlur={blurPct("minMarginBp")}
          />
          <TextField
            label="Tope de descuento (%)"
            inputMode="decimal"
            defaultValue={pctText(p.discountCapBp)}
            onBlur={blurPct("discountCapBp")}
            hint={
              s.features.pin
                ? "Por encima, el cajero pide el PIN de un encargado."
                : "Por encima, se hace igual y le llega un aviso al dueño."
            }
          />
          <SelectField
            label="Vender sin stock"
            value={p.sellWithoutStock}
            onChange={(e) => save.mutate({ sellWithoutStock: e.target.value })}
          >
            <option value="warn">Con aviso</option>
            {(s.features.pin || p.sellWithoutStock === "pin") && (
              <option value="pin">Con PIN</option>
            )}
          </SelectField>
          <SelectField
            label="Redondeo de pesables"
            value={String(p.weighedRoundingCents)}
            onChange={(e) => save.mutate({ weighedRoundingCents: Number(e.target.value) })}
            hint="El subtotal de cada pesable en Vender: $ 3.375 a $ 50 da $ 3.400."
          >
            <option value="0">Sin redondeo</option>
            <option value="1000">A $ 10</option>
            <option value="5000">A $ 50</option>
            <option value="10000">A $ 100</option>
          </SelectField>
          <TextField
            label="Días de reserva del pedido sugerido"
            inputMode="numeric"
            defaultValue={String(p.reserveDays)}
            onBlur={(e) =>
              Number(e.target.value) !== p.reserveDays &&
              save.mutate({ reserveDays: Number(e.target.value) || 0 })
            }
          />
        </div>
      </Card>
      {s.features.priceLists && (
        <>
          <Card>
            <Toggle
              label="Recalcular al cambiar de lista"
              hint="En Vender, al cambiar de lista (o al elegir un cliente con lista), lo ya cargado toma el precio nuevo."
              checked={p.recalcOnListChange}
              onChange={(v) => save.mutate({ recalcOnListChange: v })}
            />
          </Card>
          <PriceListsCard />
        </>
      )}
    </div>
  );
}

// ── Dispositivos y tickets ───────────────────────────────────────────────────

type Device = {
  id: string;
  name: string;
  kind: string;
  enabledAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
};

/** Habilitar este navegador (la Mac del mostrador o un celular): desde ahí se entra con PIN. */
function ThisDevice() {
  const qc = useQueryClient();
  const pinOn = usePinEnabled();
  const regs = useQuery({
    queryKey: ["registers"],
    queryFn: () => api<Register[]>("/api/registers"),
  });
  const [has, setHas] = useState(() => !!credentials.get().deviceToken);
  const [name, setName] = useState("Mac del mostrador");
  const [kind, setKind] = useState<"mac" | "iphone" | "tablet" | "other">("mac");
  const [registerId, setRegisterId] = useState("");
  const enable = useMutation({
    mutationFn: () =>
      api<{ token: string }>("/api/devices", {
        body: {
          name: name.trim(),
          kind,
          ...(registerId || regs.data?.[0]?.id
            ? { registerId: registerId || regs.data?.[0]?.id }
            : {}),
        },
      }),
    onSuccess: async (r) => {
      credentials.setDevice(r.token);
      setHas(true);
      toast({
        text: pinOn
          ? "Listo: en este dispositivo se entra con PIN"
          : "Listo: este dispositivo quedó habilitado",
      });
      await qc.invalidateQueries({ queryKey: ["devices"] });
      await qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo habilitar.", tone: "error" }),
  });
  if (has) {
    return (
      <Card title="Este dispositivo">
        <p className="m-0 text-sm">
          {pinOn
            ? "Está habilitado: el equipo entra con su PIN y la sesión se bloquea sola a los 5 minutos sin uso."
            : "Está habilitado: la sesión se bloquea sola a los 5 minutos sin uso y se vuelve con la contraseña."}
        </p>
      </Card>
    );
  }
  return (
    <Card
      title="Este dispositivo"
      footer={
        <Button disabled={!name.trim() || enable.isPending} onClick={() => enable.mutate()}>
          Habilitar este dispositivo
        </Button>
      }
    >
      <p className="m-0 text-sm text-texto-suave">
        {pinOn
          ? "Habilitalo para que el equipo entre con PIN (sin tu contraseña). Lo podés revocar cuando quieras."
          : "Con el PIN apagado no hace falta: todos entran con usuario y contraseña. Habilitado, la sesión se bloquea sola a los 5 minutos sin uso."}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          label="Nombre del dispositivo"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <SelectField
          label="Tipo"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="mac">Mac</option>
          <option value="iphone">iPhone</option>
          <option value="tablet">Tablet</option>
          <option value="other">Otro</option>
        </SelectField>
        <SelectField
          label="Caja"
          value={registerId}
          onChange={(e) => setRegisterId(e.target.value)}
        >
          {(regs.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
      </div>
    </Card>
  );
}

/** Balanza por puerto serie (Web Serial) y etiquetas de balanza con peso o importe. */
function ScaleCards({ s }: { s: SettingsMap }) {
  const save = useSave("scale");
  const sc = s.scale;
  const [weight, setWeight] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast({ text: (e as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const [prefixes, setPrefixes] = useState(sc.labels.prefixes.join(", "));
  return (
    <>
      <Card title="Balanza">
        <p className="m-0 text-sm text-texto-suave">
          Con una balanza conectada por USB o serie (Chrome en la Mac), el teclado de peso suma
          "Leer balanza" (F8). Si no hay balanza, todo sigue igual.
        </p>
        <Toggle
          label="Hay balanza conectada"
          checked={sc.serial}
          onChange={(v) => save.mutate({ serial: v })}
        />
        {sc.serial && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="Velocidad (baudios)"
                value={String(sc.baudRate)}
                onChange={(e) => save.mutate({ baudRate: Number(e.target.value) })}
              >
                {[1200, 2400, 4800, 9600, 19200, 38400].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Comando para pedir el peso"
                defaultValue={sc.command}
                onBlur={(e) =>
                  e.target.value !== sc.command && save.mutate({ command: e.target.value })
                }
                hint="Vacío si la balanza manda el peso sola (por ejemplo: P o W)."
              />
            </div>
            {!scaleSupported() && (
              <div className="text-sm text-peligro">
                Este navegador no puede usar la balanza: abrí Mostrador en Chrome en la Mac.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                disabled={busy || !scaleSupported()}
                onClick={() => void run(() => connectScale(sc.baudRate))}
              >
                Conectar balanza
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !scaleSupported()}
                onClick={() => void run(async () => setWeight(formatKg(await readScale(sc))))}
              >
                Probar
              </Button>
              {weight && (
                <output aria-label="Peso de prueba" className="tnum text-lg font-semibold">
                  {weight}
                </output>
              )}
            </div>
          </>
        )}
      </Card>
      <Card title="Etiquetas de balanza">
        <p className="m-0 text-sm text-texto-suave">
          Para una balanza que imprime etiquetas con el peso o el importe en el código: prefijo +
          PLU + valor + verificador. Los códigos internos de la planilla empiezan con 20: usá otro
          prefijo (21 a 29).
        </p>
        <Toggle
          label="Leer etiquetas de balanza"
          checked={sc.labels.enabled}
          onChange={(v) => save.mutate({ labels: { enabled: v } })}
        />
        {sc.labels.enabled && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Prefijos"
              value={prefixes}
              onChange={(e) => setPrefixes(e.target.value)}
              onBlur={() =>
                save.mutate({
                  labels: {
                    prefixes: prefixes
                      .split(/[,\s]+/)
                      .map((x) => x.trim())
                      .filter(Boolean),
                  },
                })
              }
              hint="Por ejemplo: 21 o 21, 22."
            />
            <SelectField
              label="Dígitos del PLU"
              value={String(sc.labels.pluDigits)}
              onChange={(e) => save.mutate({ labels: { pluDigits: Number(e.target.value) } })}
            >
              <option value="4">4</option>
              <option value="5">5</option>
              <option value="6">6</option>
            </SelectField>
            <SelectField
              label="Qué trae la etiqueta"
              value={sc.labels.value}
              onChange={(e) => save.mutate({ labels: { value: e.target.value } })}
            >
              <option value="weight">El peso (en gramos)</option>
              <option value="price">El importe</option>
            </SelectField>
            {sc.labels.value === "price" && (
              <SelectField
                label="Importe"
                value={String(sc.labels.priceDecimals)}
                onChange={(e) => save.mutate({ labels: { priceDecimals: Number(e.target.value) } })}
              >
                <option value="0">En pesos ($ 3375)</option>
                <option value="2">Con centavos ($ 33,75)</option>
              </SelectField>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

function DevicesSection({ s }: { s: SettingsMap }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["devices"], queryFn: () => api<Device[]>("/api/devices") });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/devices/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["devices"] }),
  });
  const [last, setLast] = useState<string | null>(null);
  useScanner({ onScan: (c) => setLast(c) });
  return (
    <div className="flex flex-col gap-4">
      <ThisDevice />
      <ScaleCards s={s} />
      <Card title="Prueba de la pistola">
        <p className="m-0 text-sm">
          Escaneá cualquier código con la pistola: tiene que aparecer acá abajo, entero.
        </p>
        <output
          aria-label="Último código leído"
          className="tnum rounded-lg bg-fondo px-4 py-3 text-xl font-semibold"
        >
          {last ?? "Esperando un código…"}
        </output>
      </Card>
      <Card title="Dispositivos habilitados">
        {(q.data ?? []).map((d) => (
          <div
            key={d.id}
            className="flex items-center gap-3 border-t border-borde py-2 text-sm first:border-t-0"
          >
            <span className={cx("flex-1", d.revokedAt && "text-texto-apagado line-through")}>
              {d.name}
              <span className="block text-xs text-texto-suave">
                {d.lastSeenAt
                  ? `Visto ${formatDate(new Date(d.lastSeenAt))} ${formatTime(new Date(d.lastSeenAt))}`
                  : "Sin uso todavía"}
              </span>
            </span>
            {!d.revokedAt && (
              <Button variant="ghost" onClick={() => revoke.mutate(d.id)}>
                Revocar
              </Button>
            )}
          </div>
        ))}
        {q.isError && (
          <div className="text-sm text-texto-suave">
            Para ver los dispositivos, entrá con tu cuenta de dueño.
          </div>
        )}
      </Card>
      <Card
        title="Etiquetas y códigos"
        footer={
          <>
            <Button variant="secondary" onClick={() => navigate("/productos/planilla")}>
              Planilla de códigos
            </Button>
            <Button variant="secondary" onClick={() => navigate("/productos/etiquetas")}>
              Etiquetas de góndola
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-texto-suave">
          La balanza conectada llega más adelante: hoy los pesables se venden con su botón y el
          teclado de peso.
        </p>
      </Card>
    </div>
  );
}

function TicketsSection({ s }: { s: SettingsMap }) {
  const save = useSave("tickets");
  const t = s.tickets;
  const [header, setHeader] = useState(t.header);
  const [footer, setFooter] = useState(t.footer);
  return (
    <Card footer={<Button onClick={() => save.mutate({ header, footer })}>Guardar textos</Button>}>
      <Toggle
        label="Hay impresora de tickets"
        checked={t.printer}
        onChange={(v) => save.mutate({ printer: v })}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Ancho del papel"
          value={String(t.width)}
          onChange={(e) => save.mutate({ width: Number(e.target.value) })}
        >
          <option value="58">58 mm</option>
          <option value="80">80 mm</option>
        </SelectField>
        <SelectField
          label="Copias"
          value={String(t.copies)}
          onChange={(e) => save.mutate({ copies: Number(e.target.value) })}
        >
          {[1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </SelectField>
      </div>
      <Toggle
        label="Imprimir solo al cobrar"
        checked={t.autoPrint}
        onChange={(v) => save.mutate({ autoPrint: v })}
      />
      <Toggle
        label="Deuda en el ticket"
        hint="El ticket de una venta fiada muestra el saldo total del cliente."
        checked={t.showCustomerBalance}
        onChange={(v) => save.mutate({ showCustomerBalance: v })}
      />
      <TextField label="Encabezado" value={header} onChange={(e) => setHeader(e.target.value)} />
      <TextField
        label="Pie"
        value={footer}
        onChange={(e) => setFooter(e.target.value)}
        placeholder="¡Gracias por tu compra!"
      />
    </Card>
  );
}

// ── Avisos ──────────────────────────────────────────────────────────────────

function AlertsSection({ s }: { s: SettingsMap }) {
  const save = useSave("alerts");
  const roles = Object.keys(ROLE_LABEL) as Role[];
  const toggle = (k: AlertKindCode, ch: "app" | "push", r: Role, on: boolean) => {
    const row = s.alerts[k];
    const next = on ? [...new Set([...row[ch], r])] : row[ch].filter((x) => x !== r);
    save.mutate({ [k]: { ...row, [ch]: next } });
  };
  return (
    <section
      aria-label="Matriz de avisos"
      className="overflow-x-auto rounded-card border border-borde bg-superficie"
    >
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-texto-suave">
            <th className="px-4 py-2">Aviso</th>
            {roles.map((r) => (
              <th key={r} className="px-2 py-2 text-center">
                {ROLE_LABEL[r]}
                <span className="block font-normal">app · push</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ALERT_KINDS.map((k) => (
            <tr key={k} className="border-t border-borde">
              <td className="px-4 py-2">{ALERT_LABEL[k]}</td>
              {roles.map((r) => (
                <td key={r} className="px-2 text-center whitespace-nowrap">
                  <input
                    type="checkbox"
                    aria-label={`${ALERT_LABEL[k]}: ${ROLE_LABEL[r]} en la app`}
                    checked={s.alerts[k].app.includes(r)}
                    onChange={(e) => toggle(k, "app", r, e.target.checked)}
                    className="size-4"
                  />{" "}
                  <input
                    type="checkbox"
                    aria-label={`${ALERT_LABEL[k]}: ${ROLE_LABEL[r]} por push`}
                    checked={s.alerts[k].push.includes(r)}
                    onChange={(e) => toggle(k, "push", r, e.target.checked)}
                    className="size-4"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 px-4 py-3 text-xs text-texto-suave">
        WhatsApp como canal se suma en la fase 2, con el bot.
      </p>
    </section>
  );
}

// ── Facturación, WhatsApp, datos, actividad y funciones ──────────────────────

function InvoicingSection({ s }: { s: SettingsMap }) {
  const save = useSave("invoicing");
  return (
    <Card title="Próximamente">
      <p className="m-0 text-sm">
        Desde el cobro vas a poder emitir factura A, B o C con CAE de ARCA, sin salir de Mostrador.
      </p>
      <div className="text-sm">
        <div className="font-semibold">Lo que vas a necesitar</div>
        <ul className="m-0 mt-1 pl-5 text-texto-suave">
          <li>Tu CUIT y la condición fiscal (ya los podés cargar en Negocio).</li>
          <li>El certificado digital de ARCA para facturar por web service.</li>
          <li>Un punto de venta habilitado para web service.</li>
        </ul>
      </div>
      <p className="m-0 text-xs text-texto-suave">
        El IVA de cada producto ya se carga hoy, así no hay que migrar nada.
      </p>
      {s.invoicing.notifyWhenReady ? (
        <Chip tone="ok">Te avisamos cuando esté</Chip>
      ) : (
        <Button className="self-start" onClick={() => save.mutate({ notifyWhenReady: true })}>
          Avisame cuando esté
        </Button>
      )}
    </Card>
  );
}

function WhatsappSection() {
  const navigate = useNavigate();
  return (
    <Card
      title="Fase 2"
      footer={
        <Button variant="secondary" onClick={() => navigate("/compras/proveedores")}>
          Ir a Proveedores
        </Button>
      }
    >
      <p className="m-0 text-sm">
        El bot que manda los pedidos y responde consultas llega en la fase 2.
      </p>
      <p className="m-0 text-sm text-texto-suave">
        Hoy, el WhatsApp de cada proveedor se carga en su ficha y el pedido sale con un botón que
        abre el chat con el pedido escrito.
      </p>
    </Card>
  );
}

function DataSection() {
  const me = useMe();
  return (
    <div className="flex flex-col gap-4">
      <ImportCard />
      <Card
        title="Exportar"
        footer={
          <>
            <Button
              variant="secondary"
              icon={<FileText size={18} />}
              onClick={() => void downloadFile("/api/export/products.csv", "productos.csv")}
            >
              Productos
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={18} />}
              onClick={() => void downloadFile("/api/export/customers.csv", "clientes.csv")}
            >
              Clientes
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={18} />}
              onClick={() => void downloadFile("/api/export/suppliers.csv", "proveedores.csv")}
            >
              Proveedores
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-texto-suave">En CSV, que se abre con Excel.</p>
      </Card>
      <Card title="Copia de seguridad">
        <p className="m-0 text-sm text-texto-suave">
          Todas las noches el servidor guarda una copia cifrada de los datos y las fotos fuera del
          local (7 diarias, 4 semanales y 12 mensuales). Una vez por mes se prueba restaurar.
        </p>
      </Card>
      {me?.member.role === "owner" && <ResetCard businessName={me.business.name} />}
    </div>
  );
}

type AuditRow = {
  id: string;
  action: string;
  entityType: string;
  memberName: string | null;
  deviceName: string | null;
  createdAt: string;
  before: unknown;
  after: unknown;
};

function ActivitySection() {
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const q = useQuery({
    queryKey: ["audit", type, from],
    queryFn: () =>
      api<AuditRow[]>(
        `/api/audit?limit=100${type ? `&entityType=${type}` : ""}${from ? `&from=${from}` : ""}`,
      ),
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <SelectField
          label="Tipo"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="w-48"
        >
          <option value="">Todo</option>
          {[
            "product",
            "settings",
            "member",
            "sale",
            "shift",
            "supplier",
            "customer_ledger",
            "purchase_order",
          ].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Desde"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="w-44"
        />
      </div>
      {q.isPending ? (
        <SkeletonList rows={6} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        <ul
          className="m-0 list-none overflow-hidden rounded-card border border-borde bg-superficie p-0 text-sm"
          aria-label="Actividad"
        >
          {q.data.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap gap-x-3 border-b border-borde px-4 py-2 last:border-b-0"
            >
              <span className="tnum w-28 text-texto-suave">
                {formatDate(new Date(a.createdAt)).slice(0, 5)} {formatTime(new Date(a.createdAt))}
              </span>
              <span className="flex-1 font-medium">{a.action}</span>
              <span className="text-texto-suave">
                {a.memberName ?? "—"}
                {a.deviceName ? ` · ${a.deviceName}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Catálogo online: qué categorías se muestran, el WhatsApp y el texto de bienvenida. */
function CatalogSection({ s }: { s: SettingsMap }) {
  const save = useSave("catalog");
  const me = useMe();
  const c = s.catalog;
  const cats = useQuery({
    queryKey: ["categories"],
    queryFn: () => api<{ id: string; name: string; parentId: string | null }[]>("/api/categories"),
  });
  const slug = c.slug || catalogSlug(me?.business.name ?? "");
  const url = `${window.location.origin}/c/${slug}`;
  const chosen = new Set(c.categoryIds);
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="m-0 text-sm text-texto-suave">
          Una página pública con tus productos, el precio y si hay o no (sin cantidades). El cliente
          arma el pedido y te lo manda por WhatsApp. No hay pago online.
        </p>
        <Toggle
          label="Publicar el catálogo"
          checked={c.enabled}
          onChange={(v) => save.mutate({ enabled: v })}
        />
        <TextField
          label="Dirección"
          defaultValue={c.slug}
          placeholder={catalogSlug(me?.business.name ?? "")}
          onBlur={(e) => e.target.value !== c.slug && save.mutate({ slug: e.target.value })}
          hint={url}
        />
        <TextField
          label="WhatsApp del local"
          inputMode="tel"
          defaultValue={c.whatsapp}
          placeholder="261 456-7890"
          onBlur={(e) => e.target.value !== c.whatsapp && save.mutate({ whatsapp: e.target.value })}
          hint="Ahí llegan los pedidos."
        />
        <TextField
          label="Texto de bienvenida"
          defaultValue={c.welcome}
          placeholder="Hacé tu pedido y pasá a buscarlo"
          onBlur={(e) => e.target.value !== c.welcome && save.mutate({ welcome: e.target.value })}
        />
        {c.enabled && (
          <a href={`/c/${slug}`} target="_blank" rel="noreferrer" className="text-sm font-semibold">
            Ver el catálogo
          </a>
        )}
      </Card>
      <Card title="Categorías que se muestran">
        <p className="m-0 text-sm text-texto-suave">Sin marcar ninguna, se muestran todas.</p>
        {(cats.data ?? [])
          .filter((x) => !x.parentId)
          .map((x) => (
            <Toggle
              key={x.id}
              label={x.name}
              checked={chosen.has(x.id)}
              onChange={(v) =>
                save.mutate({
                  categoryIds: v
                    ? [...c.categoryIds, x.id]
                    : c.categoryIds.filter((id) => id !== x.id),
                })
              }
            />
          ))}
      </Card>
    </div>
  );
}

function FeaturesSection({ s }: { s: SettingsMap }) {
  const save = useSave("features");
  const f = s.features;
  return (
    <Card>
      <p className="m-0 text-sm text-texto-suave">
        Mostrador arranca en modo simple. Prendé estas funciones cuando las necesites.
      </p>
      <Toggle
        label="PIN en el mostrador"
        hint={
          f.pin
            ? "El equipo entra con PIN en los dispositivos habilitados y el cajero pide el PIN de un encargado para anular, devolver, retirar o fiar de más."
            : "Apagado: todos entran con usuario y contraseña, y lo que pedía PIN se hace igual: queda en Actividad y le llega un aviso al dueño."
        }
        checked={f.pin}
        onChange={(v) => save.mutate({ pin: v })}
      />
      <Toggle
        label="Listas de precios"
        hint="Además de la minorista, listas como Mayorista con precio propio o un % sobre la minorista. Cada cliente puede tener la suya. Se arman en Precios y stock."
        checked={f.priceLists}
        onChange={(v) => save.mutate({ priceLists: v })}
      />
      <Toggle
        label="Variantes"
        hint="Sabor, color o talle: cada variante con su stock y su código, al precio del producto. Al vender, se elige cuál."
        checked={f.variants}
        onChange={(v) => save.mutate({ variants: v })}
      />
      <Toggle
        label="Motivo al quitar un ítem"
        hint="Al quitar una línea de la venta se elige por qué: se arrepintió, error de escaneo, sin plata u otro. Queda en Actividad y en el reporte de caja."
        checked={f.removeReason}
        onChange={(v) => save.mutate({ removeReason: v })}
      />
      <Toggle
        label="Promociones"
        hint="2×1, 3×2, segunda unidad, combos, % por categoría o por día."
        checked={f.promotions}
        onChange={(v) => save.mutate({ promotions: v })}
      />
      <Toggle
        label="Lotes y vencimientos"
        hint="Lote y vencimiento al recibir, y avisos de lo que vence."
        checked={f.lots}
        onChange={(v) => save.mutate({ lots: v })}
      />
      <Toggle
        label="Conteos de inventario"
        hint="Conteos ciegos por categoría o góndola."
        checked={f.counts}
        onChange={(v) => save.mutate({ counts: v })}
      />
      <Toggle
        label="Varias cajas"
        hint="Más de un puesto de cobro."
        checked={f.multiRegister}
        onChange={(v) => save.mutate({ multiRegister: v })}
      />
    </Card>
  );
}

function Section({ id, s }: { id: SectionId; s: SettingsMap }) {
  switch (id) {
    case "negocio":
      return <BusinessSection />;
    case "usuarios":
      return <UsersSection />;
    case "cajas":
      return <RegistersSection s={s} />;
    case "medios":
      return <PaymentsSection s={s} />;
    case "precios":
      return <PricingSection s={s} />;
    case "dispositivos":
      return <DevicesSection s={s} />;
    case "tickets":
      return <TicketsSection s={s} />;
    case "whatsapp":
      return <WhatsappSection />;
    case "avisos":
      return <AlertsSection s={s} />;
    case "facturacion":
      return <InvoicingSection s={s} />;
    case "datos":
      return <DataSection />;
    case "actividad":
      return <ActivitySection />;
    case "funciones":
      return <FeaturesSection s={s} />;
    case "catalogo":
      return <CatalogSection s={s} />;
  }
}

/** Ajustes: lo que se configura una vez. Entra solo el dueño. */
export function SettingsPage() {
  const can = useCan("settings");
  const wide = useWide();
  const navigate = useNavigate();
  const { section } = useParams();
  const [term, setTerm] = useState("");
  const q = useSettingsServer();
  if (!can) return <NoPermissionFor perm="settings" />;
  const t = term.trim().toLowerCase();
  const list = SECTIONS.filter(
    ([, title, desc]) => !t || `${title} ${desc}`.toLowerCase().includes(t),
  );
  const current = (SECTIONS.find(([id]) => id === section) ?? (wide ? SECTIONS[0] : null)) as
    | (typeof SECTIONS)[number]
    | null;
  const nav = (
    <nav aria-label="Secciones de ajustes" className="flex flex-col gap-1">
      <label className="mb-2 flex h-10 items-center gap-2 rounded-lg border border-borde bg-superficie px-3">
        <Search size={16} className="text-texto-suave" aria-hidden />
        <input
          aria-label="Buscar en ajustes"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Buscar"
          className="w-full bg-transparent outline-none"
        />
      </label>
      {list.map(([id, title, desc]) => (
        <button
          key={id}
          type="button"
          onClick={() => navigate(`/ajustes/${id}`)}
          className={cx(
            "flex items-center gap-2 rounded-lg px-3 py-2 text-left",
            current?.[0] === id && wide
              ? "bg-primario-suave text-primario"
              : "hover:bg-neutro-suave",
            !wide && "border-b border-borde py-3",
          )}
        >
          <span className="flex-1">
            <span className="block text-sm font-semibold">{title}</span>
            {!wide && <span className="block text-xs text-texto-suave">{desc}</span>}
          </span>
          {!wide && <ChevronRight size={16} className="text-texto-suave" aria-hidden />}
        </button>
      ))}
    </nav>
  );
  const body = current && (
    <div className="flex min-w-0 flex-col gap-4">
      <div>
        <h2 className="m-0 text-xl font-semibold">{current[1]}</h2>
        <div className="text-sm text-texto-suave">{current[2]}</div>
      </div>
      {q.isPending ? (
        <SkeletonList rows={5} />
      ) : q.isError ? (
        <ErrorState message="Los ajustes se cambian con conexión." onRetry={() => q.refetch()} />
      ) : (
        <Section key={current[0]} id={current[0]} s={q.data} />
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="m-0 text-[22px] font-semibold">Ajustes</h1>
      {wide ? (
        <div className="grid grid-cols-[240px_minmax(0,1fr)] gap-6">
          {nav}
          {body}
        </div>
      ) : current ? (
        <>
          <Button
            variant="ghost"
            className="self-start"
            icon={<ChevronLeft size={18} />}
            onClick={() => navigate("/ajustes")}
          >
            Ajustes
          </Button>
          {body}
        </>
      ) : (
        nav
      )}
    </div>
  );
}
