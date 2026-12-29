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
  MIN_PASSWORD,
  PERMISSIONS,
  type Permission,
  PROVINCES,
  parseDecimal,
  parseDenominations,
  parseMoney,
  pinByRole,
  type Role,
  type SettingsMap,
  USERNAME_RE,
} from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  History as ActivityIcon,
  Bell,
  ChevronDown,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  type LucideIcon,
  MessageCircle,
  Monitor,
  MonitorSmartphone,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  Smartphone,
  Store,
  Tag,
  ToggleRight,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useLoginOptions } from "../../app/loginOptions";
import { useCan, useMe, usePinEnabled } from "../../app/session";
import { ApiError, api, credentials, downloadFile } from "../../data/api";
import { guessDevice } from "../../lib/device";
import { scanRouter } from "../../scan/GlobalScan";
import { connectScale, readScale, scaleSupported } from "../../scan/scale";
import { syncEngine } from "../../sync";
import { Avatar, IconBubble } from "../../ui/Avatar";
import { Button, LinkButton } from "../../ui/Button";
import { Card, GroupLabel } from "../../ui/Card";
import { Checkbox } from "../../ui/Checkbox";
import { Chip } from "../../ui/Chip";
import { askConfirm } from "../../ui/confirm";
import { cx } from "../../ui/cx";
import { SelectField, TextField, Toggle } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { PasswordInput } from "../../ui/PasswordInput";
import { SearchField } from "../../ui/SearchField";
import { EmptyState, ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";
import { useWide } from "../../ui/useMedia";
import { actionLabel, ENTITIES, subjectOf } from "./activity";
import { ImportCard, ResetCard } from "./DataImport";
import { PriceListsCard } from "./PriceListsCard";

const SECTIONS = [
  ["negocio", "Negocio", "Nombre, dirección, CUIT, condición fiscal y horario"],
  ["usuarios", "Usuarios", "Invitar, rol, contraseña, PIN, qué puede hacer cada uno y desactivar"],
  [
    "cajas",
    "Cajas",
    "Puestos de cobro, fondo, diferencia aceptada, contar sin ver lo esperado y billetes",
  ],
  ["medios", "Medios de pago", "Activar, recargos, alias y CVU, QR y comisiones"],
  ["precios", "Precios y stock", "Redondeo, ganancia, descuentos y vender sin stock"],
  [
    "dispositivos",
    "Dispositivos",
    "Habilitar este equipo, balanza, prueba de la pistola y planilla de códigos",
  ],
  [
    "tickets",
    "Tickets",
    "Impresora, ancho del papel, encabezado, pie, impresión automática y copias",
  ],
  ["catalogo", "Catálogo", "Tu página pública, con pedidos por WhatsApp"],
  ["avisos", "Avisos", "Qué aviso le llega a cada rol, en la app y como notificación del celular"],
  ["datos", "Datos", "Importar, exportar y copias de seguridad"],
  ["actividad", "Actividad", "Quién cambió qué y cuándo"],
  [
    "funciones",
    "Funciones",
    "Prendé promociones, lotes y vencimientos, conteos de inventario y varias cajas",
  ],
  // Lo que llega en la fase 2, al final: hoy casi no tiene nada para tocar.
  ["whatsapp", "WhatsApp", "Próximamente el bot; hoy, pedidos por WhatsApp desde Compras"],
  ["facturacion", "Facturación electrónica", "Próximamente"],
] as const;
const ICON: Record<SectionId, LucideIcon> = {
  negocio: Store,
  usuarios: Users,
  cajas: Wallet,
  medios: CreditCard,
  precios: Tag,
  dispositivos: MonitorSmartphone,
  tickets: Printer,
  avisos: Bell,
  catalogo: Store,
  datos: Database,
  actividad: ActivityIcon,
  funciones: ToggleRight,
  whatsapp: MessageCircle,
  facturacion: ReceiptText,
};
type SectionId = (typeof SECTIONS)[number][0];

const ROLE_LABEL: Record<Role, string> = {
  owner: "Dueño",
  manager: "Encargado",
  cashier: "Cajero",
  stocker: "Repositor",
};
const pctText = (bp: number) => String(bp / 100).replace(".", ",");
/** "10" o "1,5" → puntos básicos; con basura devuelve null (y no se guarda un 0 en silencio). */
const pctBp = (s: string): number | null => {
  if (!s.trim()) return 0;
  const n = parseDecimal(s);
  return n === null ? null : Math.round(n * 100);
};
const badPct = () => toast({ text: "Poné un porcentaje, por ejemplo 10 o 1,5.", tone: "error" });
/** Recargos y comisiones van de −50 % a 50 %: más que eso es un error de tipeo. */
const pctInRange = (bp: number | null, min: number) => {
  if (bp !== null && bp >= min && bp <= 5000) return true;
  toast({
    text: `Tiene que ser un porcentaje entre ${min < 0 ? "−50" : "0"} y 50, por ejemplo 10.`,
    tone: "error",
  });
  return false;
};
const failed = (fallback: string) => (e: unknown) =>
  toast({ text: e instanceof ApiError ? e.message : fallback, tone: "error" });

function useSettingsServer(enabled = true) {
  return useQuery({
    queryKey: ["settings-server"],
    queryFn: () => api<SettingsMap>("/api/settings"),
    // Sin permiso no se pide (la API respondía 403 y llenaba la consola).
    enabled,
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

/** Un grupo de ajustes, con su botón de guardar al pie si no se guarda solo. */
function Block({
  title,
  detail,
  children,
  footer,
}: {
  title?: string;
  detail?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Card title={title} detail={detail}>
      {children}
      {footer && <div className="flex flex-wrap gap-2">{footer}</div>}
    </Card>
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
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  if (!f) return <SkeletonList rows={4} />;
  const set = (k: keyof Business) => (e: { target: { value: string } }) =>
    setF((x) => (x ? { ...x, [k]: e.target.value || null } : x));
  return (
    <Block
      footer={
        <Button disabled={!f.name?.trim()} busy={save.isPending} onClick={() => save.mutate()}>
          Guardar cambios
        </Button>
      }
    >
      <TextField label="Nombre" value={f.name} onChange={set("name")} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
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
    </Block>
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
  /** Unió su cuenta Patio. */
  patio: boolean;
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
  const patioOn = useLoginOptions().patio;
  const q = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/members") });
  const [f, setF] = useState(EMPTY_MEMBER);
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["members"] });
  const counter = f.role === "cashier" || f.role === "stocker";
  // Cómo va a entrar cada uno: PIN (si está prendido), usuario y contraseña, o email.
  const byUser = counter && !pinOn;
  const pinError =
    pinOn && counter && !f.pin
      ? "Cajeros y repositores entran con PIN: poné uno de 4 a 6 números."
      : pinOn && f.pin && f.pin.length < 4
        ? "El PIN tiene que tener de 4 a 6 números."
        : null;
  const userError =
    byUser && f.username && !USERNAME_RE.test(f.username)
      ? "De 3 a 30 letras o números, sin espacios."
      : null;
  const passwordError =
    f.password && f.password.length < MIN_PASSWORD ? `Al menos ${MIN_PASSWORD} caracteres.` : null;
  const canInvite =
    Boolean(f.name.trim()) &&
    !pinError &&
    !userError &&
    !passwordError &&
    (byUser ? Boolean(f.username && f.password) : counter || Boolean(f.email.trim()));
  const invite = useMutation({
    mutationFn: () =>
      api("/api/members", {
        body: {
          name: f.name.trim(),
          role: f.role,
          email: (!counter && f.email.trim()) || null,
          username: (byUser && f.username) || null,
          phone: f.phone || null,
          ...(f.password && !(counter && pinOn) ? { password: f.password } : {}),
          ...(f.pin && pinOn ? { pin: f.pin } : {}),
        },
      }),
    onSuccess: async () => {
      toast({
        text: f.password
          ? `Listo: ya puede entrar con su ${byUser ? "usuario" : "email"} y contraseña`
          : f.email && (f.role === "manager" || f.role === "owner")
            ? patioOn
              ? "Listo: que toque «Entrar con Patio» y use ese email"
              : "Listo: que cree su cuenta con ese email desde el ingreso"
            : !pinOn
              ? "Listo: ponele una contraseña para que pueda entrar"
              : credentials.get().deviceToken
                ? "Listo: ya puede entrar con su PIN en este dispositivo"
                : "Listo. Para que entre con su PIN, habilitá la Mac del mostrador en Ajustes › Dispositivos.",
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
    onSuccess: async () => {
      toast({ text: "PIN cambiado" });
      await qc.invalidateQueries({ queryKey: ["members"] });
    },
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
  const unlink = useMutation({
    mutationFn: (id: string) => api(`/api/members/${id}/patio`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ text: "Cuenta Patio desunida" });
      await refresh();
    },
    onError: (e) =>
      toast({ text: e instanceof ApiError ? e.message : "No se pudo desunir.", tone: "error" }),
  });
  const fine = (role: Role) =>
    ALL_PERMISSIONS.filter((p) => PERMISSIONS[p].optional?.includes(role) || pinByRole(role, p));
  return (
    <div className="flex flex-col gap-4">
      <Block title="Equipo">
        {q.isPending ? (
          <SkeletonList rows={4} />
        ) : q.isError ? (
          <ErrorState onRetry={() => q.refetch()} />
        ) : (
          <ul className="pui-list pui-list--divided -mx-3" aria-label="Equipo">
            {q.data.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  aria-expanded={open === m.id}
                  className="pui-row"
                  onClick={() => setOpen(open === m.id ? null : m.id)}
                >
                  <span className="pui-row__lead">
                    <Avatar name={m.name} />
                  </span>
                  <span className={cx("pui-row__body", !m.active && "text-texto-suave")}>
                    <span className="pui-row__title">{m.name}</span>
                    <span className="pui-row__sub block truncate">
                      {[m.username && `Usuario: ${m.username}`, m.email, m.phone]
                        .filter(Boolean)
                        .join(" · ") || "Sin usuario ni email"}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    {!m.active && <Chip tone="neutro">Desactivado</Chip>}
                    {m.active && pinOn && !m.hasPin && <Chip tone="alerta">Sin PIN</Chip>}
                    {m.active && !pinOn && !m.hasAccount && !(patioOn && m.email) && (
                      <Chip tone="alerta">Sin contraseña</Chip>
                    )}
                    <Chip tone="marca">{ROLE_LABEL[m.role]}</Chip>
                  </span>
                  <ChevronDown
                    aria-hidden
                    className={cx(
                      "pui-row__chev transition-transform",
                      open === m.id && "rotate-180",
                    )}
                  />
                </button>
                {open === m.id && (
                  <div className="mx-3 mb-4 flex flex-col gap-4 rounded-card bg-fondo-suave p-4">
                    <div className="grid items-start gap-4 sm:grid-cols-2">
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
                    <div className="flex flex-col">
                      <GroupLabel as="h3">Qué más puede hacer</GroupLabel>
                      {fine(m.role).map((p) => {
                        const base = PERMISSIONS[p].grants[m.role];
                        const value = m.overrides[p] ?? base;
                        // Lo que pide PIN (o va con aviso) se puede quitar: "Pedile a un encargado".
                        const byPin = base === "pin";
                        const usual = byPin || base === "allow";
                        return (
                          <Toggle
                            key={p}
                            label={PERMISSIONS[p].label}
                            hint={`Por el rol: ${baseLabel(m.role, p, pinOn)}`}
                            checked={byPin ? value !== "deny" : value === "allow"}
                            onChange={(v) =>
                              perms.mutate({
                                id: m.id,
                                body: { [p]: v === usual ? null : v ? "allow" : "deny" },
                              })
                            }
                          />
                        );
                      })}
                      {!fine(m.role).length && (
                        <p className="text-texto-suave">Este rol no tiene permisos opcionales.</p>
                      )}
                    </div>
                    {m.patio && (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p>
                          Entra con su cuenta Patio.{" "}
                          <span className="text-texto-suave">
                            Desunila si la unió con el usuario equivocado.
                          </span>
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          busy={unlink.isPending}
                          onClick={async () => {
                            const ok = await askConfirm({
                              title: `¿Desunir la cuenta Patio de ${m.name}?`,
                              body: "Se cierra lo que tenga abierto con Patio. Para volver a usarla, la une de nuevo al entrar.",
                              confirm: "Desunir",
                              danger: true,
                            });
                            if (ok) unlink.mutate(m.id);
                          }}
                        >
                          Desunir
                        </Button>
                      </div>
                    )}
                    <Button
                      variant={m.active ? "danger-soft" : "outline"}
                      size="sm"
                      className="self-start"
                      onClick={async () => {
                        const ok =
                          !m.active ||
                          (await askConfirm({
                            title: `¿Desactivar a ${m.name}?`,
                            body: "No va a poder entrar. Lo que hizo queda guardado y lo podés volver a activar.",
                            confirm: "Desactivar",
                            danger: true,
                          }));
                        if (ok) patch.mutate({ id: m.id, body: { active: !m.active } });
                      }}
                    >
                      {m.active ? "Desactivar usuario" : "Volver a activar"}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Block>
      <Block
        title="Invitar"
        footer={
          <Button
            disabled={!canInvite}
            busy={invite.isPending}
            busyLabel="Invitando…"
            onClick={() => invite.mutate()}
          >
            Invitar
          </Button>
        }
      >
        <div className="grid items-start gap-4 sm:grid-cols-2">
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
          {byUser && (
            <TextField
              label="Usuario"
              autoCapitalize="none"
              autoComplete="off"
              value={f.username}
              onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().trim() })}
              hint="Con esto entra, sin email. Por ejemplo: lucia."
              error={userError}
            />
          )}
          {!counter && (
            <TextField
              label="Email"
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              hint="Entra con su email."
            />
          )}
          {!(counter && pinOn) && (
            <TextField
              label="Contraseña"
              type="password"
              autoComplete="new-password"
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
              hint={
                byUser
                  ? `Al menos ${MIN_PASSWORD} caracteres. La persona la puede cambiar después.`
                  : patioOn
                    ? "Dejala vacía si va a entrar con Patio y ese email."
                    : "Si la dejás vacía, la crea la persona al entrar con ese email."
              }
              error={passwordError}
            />
          )}
          {pinOn && (
            <TextField
              label="PIN"
              inputMode="numeric"
              value={f.pin}
              onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              hint="De 4 a 6 números, para entrar en la Mac del mostrador."
              error={f.pin || counter ? pinError : undefined}
            />
          )}
          <TextField
            label="Teléfono"
            inputMode="tel"
            value={f.phone}
            onChange={(e) => setF({ ...f, phone: e.target.value })}
          />
        </div>
      </Block>
    </div>
  );
}

function PasswordField({ has, onSave }: { has: boolean; onSave: (password: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex items-end gap-2">
      <PasswordInput
        label={has ? "Contraseña nueva" : "Contraseña"}
        autoComplete="new-password"
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="flex-1"
      />
      <Button
        variant="outline"
        size="lg"
        disabled={v.length < MIN_PASSWORD}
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
        variant="outline"
        size="lg"
        disabled={v.length < 4}
        onClick={() => {
          onSave(v);
          setV("");
        }}
      >
        Cambiar PIN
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
    onError: failed("No se pudo guardar."),
  });
  const add = useMutation({
    mutationFn: () =>
      api("/api/registers", { body: { name: `Caja ${(q.data?.length ?? 0) + 1}` } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registers"] }),
    onError: failed("No se pudo agregar la caja."),
  });
  return (
    <div className="flex flex-col gap-4">
      {q.isPending && <SkeletonList rows={2} />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {(q.data ?? []).map((r) => (
        <Block key={r.id} title={r.name}>
          <div className="grid items-start gap-4 sm:grid-cols-3">
            <TextField
              label="Nombre"
              defaultValue={r.name}
              onBlur={(e) =>
                !e.target.value.trim()
                  ? toast({ text: "La caja necesita un nombre.", tone: "error" })
                  : e.target.value.trim().length > 40
                    ? toast({
                        text: "El nombre de la caja: como mucho 40 caracteres.",
                        tone: "error",
                      })
                    : e.target.value.trim() !== r.name &&
                      upd.mutate({ id: r.id, body: { name: e.target.value.trim() } })
              }
            />
            <TextField
              label="Fondo sugerido"
              inputMode="decimal"
              defaultValue={String(r.suggestedFloatCents / 100)}
              onBlur={(e) =>
                parseMoney(e.target.value) === null || (parseMoney(e.target.value) ?? 0) < 0
                  ? toast({ text: "Poné un monto, por ejemplo 20000.", tone: "error" })
                  : upd.mutate({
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
                parseMoney(e.target.value) === null
                  ? toast({ text: "Poné un monto, por ejemplo 500.", tone: "error" })
                  : upd.mutate({
                      id: r.id,
                      body: { toleranceCents: parseMoney(e.target.value) ?? 0 },
                    })
              }
              hint="Más que esto, pide comentario y avisa al dueño."
            />
          </div>
        </Block>
      ))}
      {s.features.multiRegister ? (
        <Button
          variant="secondary"
          className="self-start"
          icon={<Plus aria-hidden />}
          busy={add.isPending}
          onClick={() => add.mutate()}
        >
          Agregar puesto de cobro
        </Button>
      ) : (
        <p className="text-texto-suave">
          Para tener más de una caja, prendé “Varias cajas” en{" "}
          <Link to="/ajustes/funciones" className="pui-link">
            Funciones
          </Link>
          .
        </p>
      )}
      <Block
        title="Arqueo"
        footer={
          <Button
            onClick={() => {
              const parsed = parseDenominations(denoms);
              if (!parsed)
                return toast({
                  text: "Billetes: montos enteros separados por coma, por ejemplo 20000, 10000, 2000.",
                  tone: "error",
                });
              save.mutate({ denominations: parsed });
            }}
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
      </Block>
    </div>
  );
}

// ── Medios de pago ──────────────────────────────────────────────────────────

function PaymentsSection({ s }: { s: SettingsMap }) {
  const save = useSave("payments");
  const [alias, setAlias] = useState(s.payments.alias);
  const [cvu, setCvu] = useState(s.payments.cvu);
  const cvuError = cvu.trim() && !/^\d{22}$/.test(cvu.trim()) ? "Son 22 números, sin letras" : null;
  const fileRef = useRef<HTMLInputElement>(null);
  const methods = Object.keys(s.payments.methods) as (keyof SettingsMap["payments"]["methods"])[];
  return (
    <div className="flex flex-col gap-4">
      {methods.map((m) => {
        const cfg = s.payments.methods[m];
        const label = m === "account" ? "Fiado" : METHOD_LABEL[m];
        return (
          <Block key={m} title={label}>
            <Toggle
              label={`Aceptar ${label.toLowerCase()}`}
              checked={cfg.enabled}
              onChange={(v) => save.mutate({ methods: { [m]: { enabled: v } } })}
            />
            {/* Apagado, su recargo y su comisión no se usan: no ocupan lugar. */}
            {cfg.enabled && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label={`Recargo ${label} (%)`}
                  inputMode="decimal"
                  defaultValue={pctText(cfg.surchargeBp)}
                  onBlur={(e) => {
                    const bp = pctBp(e.target.value);
                    if (bp === null) return badPct();
                    if (pctInRange(bp, -5000) && bp !== cfg.surchargeBp)
                      save.mutate({ methods: { [m]: { surchargeBp: bp } } });
                  }}
                  hint="Se suma al cobrar. Negativo es un descuento."
                />
                <TextField
                  label={`Comisión ${label} (%)`}
                  inputMode="decimal"
                  defaultValue={pctText(cfg.feeBp)}
                  onBlur={(e) => {
                    const bp = pctBp(e.target.value);
                    if (bp === null) return badPct();
                    if (pctInRange(bp, 0) && bp !== cfg.feeBp)
                      save.mutate({ methods: { [m]: { feeBp: bp } } });
                  }}
                  hint="Lo que te descuentan a vos. Se usa en los reportes."
                />
              </div>
            )}
          </Block>
        );
      })}
      {/* Todo se guarda solo, como los interruptores: no hay un botón para unos y no para
          otros (ronda 3). */}
      <Block title="Transferencia y QR" detail="Se guarda solo al salir de cada campo.">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <TextField
            label="Alias"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            onBlur={() => alias.trim() !== s.payments.alias && save.mutate({ alias: alias.trim() })}
          />
          <TextField
            label="CVU"
            inputMode="numeric"
            value={cvu}
            onChange={(e) => setCvu(e.target.value)}
            onBlur={() =>
              !cvuError && cvu.trim() !== s.payments.cvu && save.mutate({ cvu: cvu.trim() })
            }
            error={cvuError}
            hint="22 números."
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {s.payments.qrImage ? (
            <img
              src={s.payments.qrImage}
              alt="QR del local"
              className="size-24 rounded-ui border border-borde bg-white object-contain p-1"
            />
          ) : (
            <span
              aria-hidden
              className="grid size-24 place-items-center rounded-ui border border-dashed border-borde-fuerte text-texto-suave"
            >
              <QrCode />
            </span>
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
          <div className="flex min-w-0 flex-1 basis-52 flex-col items-start gap-2">
            <span className="text-sm text-texto-suave">
              El QR se muestra en pantalla al cobrar con transferencia.
            </span>
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              {s.payments.qrImage ? "Cambiar imagen del QR" : "Subir imagen del QR"}
            </Button>
          </div>
        </div>
      </Block>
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
      pctBp(e.target.value) === null
        ? badPct()
        : pctBp(e.target.value) !== p[k] && save.mutate({ [k]: pctBp(e.target.value) });
  return (
    <div className="flex flex-col gap-4">
      <Block>
        <div className="grid items-start gap-4 sm:grid-cols-2">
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
      </Block>
      {s.features.priceLists && (
        <>
          <Block>
            <Toggle
              label="Recalcular al cambiar de lista"
              hint="En Vender, al cambiar de lista (o al elegir un cliente con lista), lo ya cargado toma el precio nuevo."
              checked={p.recalcOnListChange}
              onChange={(v) => save.mutate({ recalcOnListChange: v })}
            />
          </Block>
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
  // El nombre y el tipo propuestos salen del equipo desde el que se abre (no siempre es la Mac).
  const guess = guessDevice();
  const [name, setName] = useState(guess.name);
  const [kind, setKind] = useState<"mac" | "iphone" | "tablet" | "other">(guess.kind);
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
      <Block title="Este dispositivo">
        <Notice tone="ok">
          {pinOn
            ? "Está habilitado: el equipo entra con su PIN y la sesión se bloquea sola a los 5 minutos sin uso."
            : "Está habilitado: la sesión se bloquea sola a los 5 minutos sin uso y se vuelve con la contraseña."}
        </Notice>
      </Block>
    );
  }
  return (
    <Block
      title="Este dispositivo"
      footer={
        <Button disabled={!name.trim()} busy={enable.isPending} onClick={() => enable.mutate()}>
          Habilitar este dispositivo
        </Button>
      }
    >
      <p className="text-texto-suave">
        {pinOn
          ? "Habilitalo para que el equipo entre con PIN (sin tu contraseña). Lo podés revocar cuando quieras."
          : "Con el PIN apagado no hace falta: todos entran con usuario y contraseña. Habilitado, la sesión se bloquea sola a los 5 minutos sin uso."}
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-3">
        <TextField
          label="Nombre del dispositivo"
          value={name}
          // Viene con un nombre propuesto: al entrar se selecciona entero, así lo que se tipea
          // lo reemplaza en vez de mezclarse (ronda 3: "Mac del mostMac del mostradorrador").
          onFocus={(e) => e.currentTarget.select()}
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
    </Block>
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
      <Card
        title="Balanza"
        detail="Con una balanza conectada por USB o serie (Chrome en la Mac), el teclado de peso suma «Leer balanza» (F8). Si no hay balanza, todo sigue igual."
      >
        <Toggle
          label="Hay balanza conectada"
          checked={sc.serial}
          onChange={(v) => save.mutate({ serial: v })}
        />
        {sc.serial && (
          <>
            <div className="grid items-start gap-4 sm:grid-cols-2">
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
              <Notice tone="warn">
                Este navegador no puede usar la balanza: abrí Mostrador en Chrome en la Mac.
              </Notice>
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
                <output aria-label="Peso de prueba" className="tnum text-xl font-semibold">
                  {weight}
                </output>
              )}
            </div>
          </>
        )}
      </Card>
      <Card
        title="Etiquetas de balanza"
        detail="Para una balanza que imprime etiquetas con el peso o el importe en el código: prefijo + PLU + valor + verificador. Los códigos internos de la planilla empiezan con 20: usá otro prefijo (21 a 29)."
      >
        <Toggle
          label="Leer etiquetas de balanza"
          checked={sc.labels.enabled}
          onChange={(v) => save.mutate({ labels: { enabled: v } })}
        />
        {sc.labels.enabled && (
          <div className="grid items-start gap-4 sm:grid-cols-2">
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
    onSuccess: async () => {
      toast({ text: "Dispositivo revocado" });
      await qc.invalidateQueries({ queryKey: ["devices"] });
    },
    onError: failed("No se pudo revocar."),
  });
  const [last, setLast] = useState<string | null>(null);
  // Mientras se prueba la pistola, el escaneo se muestra acá y no abre la ficha rápida.
  useEffect(() => scanRouter.claim((c) => setLast(c)), []);
  return (
    <div className="flex flex-col gap-4">
      <ThisDevice />
      <ScaleCards s={s} />
      <Block title="Prueba de la pistola">
        <p>Escaneá cualquier código con la pistola: tiene que aparecer acá abajo, entero.</p>
        <output
          aria-label="Último código leído"
          className={cx(
            "flex min-h-16 items-center justify-center rounded-card px-4 text-center text-xl font-semibold tabular-nums",
            last ? "bg-exito-suave text-exito" : "bg-neutro text-texto-suave",
          )}
        >
          {last ?? "Esperando un código…"}
        </output>
      </Block>
      <Block title="Dispositivos habilitados">
        {q.isPending ? (
          <SkeletonList rows={2} />
        ) : q.isError ? (
          <p className="text-texto-suave">
            Para ver los dispositivos, entrá con tu cuenta de dueño.
          </p>
        ) : !q.data.length ? (
          <p className="text-texto-suave">Todavía no hay ninguno.</p>
        ) : (
          <List divided label="Dispositivos" className="-mx-3">
            {q.data.map((d) => (
              <Row
                key={d.id}
                leading={
                  <IconBubble
                    icon={d.kind === "iphone" ? Smartphone : Monitor}
                    tone={d.revokedAt ? "neutro" : "marca"}
                  />
                }
                title={d.name}
                detail={
                  d.lastSeenAt
                    ? `Visto el ${formatDate(new Date(d.lastSeenAt))} a las ${formatTime(new Date(d.lastSeenAt))}`
                    : "Sin uso todavía"
                }
                trailing={d.revokedAt ? <Chip tone="neutro">Revocado</Chip> : undefined}
                actions={
                  !d.revokedAt && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        const ok = await askConfirm({
                          title: `¿Revocar ${d.name}?`,
                          body: "Ahí no se va a poder entrar más con PIN hasta que lo habilites de nuevo.",
                          confirm: "Revocar",
                          danger: true,
                        });
                        if (ok) revoke.mutate(d.id);
                      }}
                    >
                      Revocar
                    </Button>
                  )
                }
              />
            ))}
          </List>
        )}
      </Block>
      <Block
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
        <p className="text-texto-suave">
          La balanza conectada llega más adelante: hoy los pesables se venden con su botón y el
          teclado de peso.
        </p>
      </Block>
    </div>
  );
}

function TicketsSection({ s }: { s: SettingsMap }) {
  const save = useSave("tickets");
  const t = s.tickets;
  const [header, setHeader] = useState(t.header);
  const [footer, setFooter] = useState(t.footer);
  return (
    <Block footer={<Button onClick={() => save.mutate({ header, footer })}>Guardar textos</Button>}>
      <Toggle
        label="Hay impresora de tickets"
        checked={t.printer}
        onChange={(v) => save.mutate({ printer: v })}
      />
      <div className="grid items-start gap-4 sm:grid-cols-3">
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
        hint="El ticket sale apenas se cobra, sin tocar Imprimir."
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
        placeholder="Gracias por tu compra"
      />
    </Block>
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
  const wide = useWide();
  const [kind, setKind] = useState<AlertKindCode | null>(null);
  const summary = (k: AlertKindCode) => {
    const who = roles.filter((r) => s.alerts[k].app.includes(r) || s.alerts[k].push.includes(r));
    return who.length ? who.map((r) => ROLE_LABEL[r]).join(", ") : "A nadie";
  };
  // En el celular, una fila por aviso que se abre con sus roles (la tabla de ocho columnas no
  // entraba, y con todo abierto eran once pantallas).
  if (!wide)
    return (
      <section aria-label="Matriz de avisos" className="flex flex-col gap-4">
        <ul className="pui-list pui-list--card" aria-label="Avisos">
          {ALERT_KINDS.map((k) => (
            <li key={k}>
              <button
                type="button"
                aria-expanded={kind === k}
                className="pui-row"
                onClick={() => setKind(kind === k ? null : k)}
              >
                <span className="pui-row__body">
                  <span className="pui-row__title">{ALERT_LABEL[k]}</span>
                  <span className="pui-row__sub">{summary(k)}</span>
                </span>
                <ChevronDown
                  aria-hidden
                  className={cx("pui-row__chev transition-transform", kind === k && "rotate-180")}
                />
              </button>
              {kind === k && (
                <div className="mx-3 mb-3 rounded-ui bg-fondo-suave px-3 py-1">
                  {roles.map((r) => (
                    <div
                      key={r}
                      className="flex items-center gap-4 border-t border-borde first:border-t-0"
                    >
                      <span className="flex-1 font-medium">{ROLE_LABEL[r]}</span>
                      <Checkbox
                        showLabel
                        label="App"
                        checked={s.alerts[k].app.includes(r)}
                        onChange={(v) => toggle(k, "app", r, v)}
                      />
                      <Checkbox
                        showLabel
                        label="Celular"
                        checked={s.alerts[k].push.includes(r)}
                        onChange={(v) => toggle(k, "push", r, v)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="text-sm text-texto-suave">
          “Celular” es la notificación aunque la app esté cerrada. WhatsApp como canal se suma más
          adelante, con el bot.
        </p>
      </section>
    );
  return (
    <section aria-label="Matriz de avisos" className="flex flex-col gap-4">
      <div className="pui-table-wrap">
        <table className="pui-table min-w-[640px]">
          <thead>
            <tr>
              <th rowSpan={2}>Aviso</th>
              {roles.map((r) => (
                <th key={r} colSpan={2} className="border-b-0 pb-0 text-center">
                  {ROLE_LABEL[r]}
                </th>
              ))}
            </tr>
            <tr>
              {roles.flatMap((r) => [
                <th key={`${r}-app`} className="px-1 pt-1 text-center text-xs font-normal">
                  App
                </th>,
                <th key={`${r}-push`} className="px-1 pt-1 text-center text-xs font-normal">
                  Celular
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {ALERT_KINDS.map((k) => (
              <tr key={k} className="hover:bg-paso">
                <td className="font-medium">{ALERT_LABEL[k]}</td>
                {roles.flatMap((r) =>
                  (["app", "push"] as const).map((ch) => (
                    <td key={`${r}-${ch}`} className="px-1 text-center">
                      <Checkbox
                        label={`${ALERT_LABEL[k]}: ${ROLE_LABEL[r]} ${ch === "app" ? "en la app" : "por notificación"}`}
                        checked={s.alerts[k][ch].includes(r)}
                        onChange={(v) => toggle(k, ch, r, v)}
                      />
                    </td>
                  )),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-texto-suave">
        “Celular” es la notificación aunque la app esté cerrada. WhatsApp como canal se suma más
        adelante, con el bot.
      </p>
    </section>
  );
}

// ── Facturación, WhatsApp, datos, actividad y funciones ──────────────────────

function InvoicingSection({ s }: { s: SettingsMap }) {
  const save = useSave("invoicing");
  return (
    <Block title="Factura electrónica · próximamente">
      <p>
        Desde el cobro vas a poder emitir factura A, B o C con CAE de ARCA, sin salir de Mostrador.
      </p>
      <div>
        <div className="font-semibold">Lo que vas a necesitar</div>
        <ul className="m-0 mt-1 list-disc pl-5 text-texto-suave marker:text-marca">
          <li>Tu CUIT y la condición fiscal (ya los podés cargar en Negocio).</li>
          <li>El certificado digital de ARCA para facturar por web service.</li>
          <li>Un punto de venta habilitado para web service.</li>
        </ul>
      </div>
      <p className="text-sm text-texto-suave">
        El IVA de cada producto ya se carga hoy, así no hay que migrar nada.
      </p>
      {s.invoicing.notifyWhenReady ? (
        <Chip tone="ok">Te avisamos cuando esté</Chip>
      ) : (
        <Button className="self-start" onClick={() => save.mutate({ notifyWhenReady: true })}>
          Avisame cuando esté
        </Button>
      )}
    </Block>
  );
}

function WhatsappSection() {
  const navigate = useNavigate();
  return (
    <Block
      title="Más adelante"
      footer={
        <Button variant="secondary" onClick={() => navigate("/compras/proveedores")}>
          Ir a Proveedores
        </Button>
      }
    >
      <p>El bot que manda los pedidos y responde consultas llega más adelante.</p>
      <p className="text-texto-suave">
        Hoy, el WhatsApp de cada proveedor se carga en su ficha y el pedido sale con un botón que
        abre el chat con el pedido escrito.
      </p>
    </Block>
  );
}

const download = (path: string, name: string) =>
  downloadFile(path, name).catch(() =>
    toast({ text: "No se pudo descargar. Probá de nuevo.", tone: "error" }),
  );

function DataSection() {
  const me = useMe();
  return (
    <div className="flex flex-col gap-4">
      <ImportCard />
      <Block
        title="Exportar"
        footer={
          <>
            <Button
              variant="secondary"
              icon={<Download aria-hidden />}
              onClick={() => download("/api/export/products.csv", "productos.csv")}
            >
              Productos
            </Button>
            <Button
              variant="secondary"
              icon={<Download aria-hidden />}
              onClick={() => download("/api/export/customers.csv", "clientes.csv")}
            >
              Clientes
            </Button>
            <Button
              variant="secondary"
              icon={<Download aria-hidden />}
              onClick={() => download("/api/export/suppliers.csv", "proveedores.csv")}
            >
              Proveedores
            </Button>
          </>
        }
      >
        <p className="text-texto-suave">En CSV, que se abre con Excel.</p>
      </Block>
      <Block title="Copia de seguridad">
        <p className="text-texto-suave">
          Todas las noches el servidor guarda una copia cifrada de los datos y las fotos fuera del
          local (7 diarias, 4 semanales y 12 mensuales). Una vez por mes se prueba restaurar.
        </p>
      </Block>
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
          className="min-w-44 flex-1 sm:max-w-64"
        >
          <option value="">Todo</option>
          {ENTITIES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Desde"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="min-w-36 flex-1 sm:max-w-48"
        />
      </div>
      {q.isPending ? (
        <SkeletonList rows={6} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState
          icon={<ActivityIcon />}
          title={type || from ? "Nada con esos filtros" : "Todavía no hay actividad"}
          body="Acá queda quién cambió precios, permisos, ajustes y datos del negocio."
        />
      ) : (
        <List card label="Actividad">
          {q.data.map((a) => {
            const what = subjectOf(a.before, a.after);
            return (
              <Row
                key={a.id}
                leading={
                  a.memberName ? <Avatar name={a.memberName} /> : <IconBubble icon={ActivityIcon} />
                }
                title={
                  <span className="font-medium">
                    {actionLabel(a.action, a.entityType)}
                    {what && <span className="text-texto-suave"> · {what}</span>}
                  </span>
                }
                detail={[a.memberName ?? "El sistema", a.deviceName].filter(Boolean).join(" · ")}
                trailing={
                  <span className="text-sm font-normal text-texto-suave">
                    {formatDate(new Date(a.createdAt)).slice(0, 5)}{" "}
                    {formatTime(new Date(a.createdAt))}
                  </span>
                }
              />
            );
          })}
        </List>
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
      <Card label="Catálogo">
        <p className="pui-text text-texto-suave">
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
          <LinkButton
            href={`/c/${slug}`}
            target="_blank"
            rel="noreferrer"
            variant="secondary"
            icon={<ExternalLink />}
            className="self-start"
          >
            Ver el catálogo
          </LinkButton>
        )}
      </Card>
      <Card title="Categorías que se muestran" detail="Sin marcar ninguna, se muestran todas.">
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
    <Block>
      <p className="text-texto-suave">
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
    </Block>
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
  const { section } = useParams();
  const [term, setTerm] = useState("");
  const q = useSettingsServer(can);
  if (!can) return <NoPermissionFor perm="settings" />;
  const t = term.trim().toLowerCase();
  const list = SECTIONS.filter(
    ([, title, desc]) => !t || `${title} ${desc}`.toLowerCase().includes(t),
  );
  const current = (SECTIONS.find(([id]) => id === section) ?? (wide ? SECTIONS[0] : null)) as
    | (typeof SECTIONS)[number]
    | null;
  const nav = (
    <nav aria-label="Secciones de ajustes" className="flex flex-col gap-4">
      <SearchField
        label="Buscar en ajustes"
        placeholder="Buscar un ajuste"
        value={term}
        onChange={setTerm}
      />
      {!list.length ? (
        <p className="px-3 text-texto-suave">No hay ajustes con “{term.trim()}”.</p>
      ) : wide ? (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {list.map(([id, title]) => {
            const Icon = ICON[id];
            return (
              <li key={id}>
                <Link
                  to={`/ajustes/${id}`}
                  aria-current={current?.[0] === id ? "page" : undefined}
                  className="pui-navitem"
                >
                  <Icon aria-hidden />
                  <span>{title}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <List divided label="Ajustes" className="-mx-3">
          {list.map(([id, title, desc]) => (
            <Row
              key={id}
              to={`/ajustes/${id}`}
              leading={<IconBubble icon={ICON[id]} />}
              title={title}
              detail={desc}
              chevron
            />
          ))}
        </List>
      )}
    </nav>
  );
  const body =
    current &&
    (q.isPending ? (
      <SkeletonList rows={5} />
    ) : q.isError ? (
      <ErrorState message="Los ajustes se cambian con conexión." onRetry={() => q.refetch()} />
    ) : (
      <Section key={current[0]} id={current[0]} s={q.data} />
    ));
  return (
    <Page>
      {!wide && current ? (
        <PageHeader title={current[1]} back={{ label: "Volver a Ajustes", to: "/ajustes" }} />
      ) : (
        <PageHeader root title="Ajustes" />
      )}
      {wide ? (
        <div className="grid grid-cols-[15rem_minmax(0,1fr)] items-start gap-8">
          <div className="sticky top-6">{nav}</div>
          <div className="flex max-w-3xl min-w-0 flex-col gap-5">
            {current && (
              <div>
                <h2 className="pui-title">{current[1]}</h2>
                <p className="text-texto-suave">{current[2]}</p>
              </div>
            )}
            {body}
          </div>
        </div>
      ) : (
        (body ?? nav)
      )}
    </Page>
  );
}
