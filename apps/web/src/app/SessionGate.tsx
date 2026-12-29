import type { Permission } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { api, credentials } from "../data/api";
import { localDb, PULL_TABLES } from "../data/db";
import { isSaleInProgress } from "../lib/saleActivity";
import { LockScreen } from "../pages/auth/LockScreen";
import { LoginPage } from "../pages/auth/LoginPage";
import { SetPinPrompt } from "../pages/auth/SetPinPrompt";
import { SwitchUser } from "../pages/auth/SwitchUser";
import { SetupBusinessPage } from "../pages/home/Setup";
import { clearLocalData } from "../pages/settings/DataImport";
import { primeSaleNumbers } from "../sell/complete";
import { syncEngine } from "../sync";
import { useSyncStatus } from "../sync/status";
import { SkeletonList } from "../ui/States";
import { LiveShell } from "./LiveShell";
import { lockScreen, useLockState } from "./lock";
import type { ModuleId } from "./modules";
import { type Me, SessionProvider, useSessionQuery, useSignOut } from "./session";

/** Módulos que ve cada uno según sus permisos (lo que no puede usar, no aparece). */
export function modulesFor(me: Me): ModuleId[] {
  const p = me.permissions;
  const can = (x: Permission) => p[x] !== "deny";
  const mods: ModuleId[] = ["inicio"];
  if (can("sell")) mods.push("vender");
  if (can("shift")) mods.push("caja");
  mods.push("productos");
  // Con "anotar faltantes" sola no alcanza: ninguna pantalla de Compras se le abre a quien no
  // arma pedidos ni recibe.
  if (can("build_orders") || can("count_receive")) mods.push("compras");
  if (can("sell")) mods.push("clientes");
  if (can("reports")) mods.push("reportes");
  if (can("settings")) mods.push("ajustes");
  return mods;
}

const LOGIN_OPTIONS = "mostrador.loginOptions";

/** Si el ingreso con PIN está prendido (se recuerda para abrir sin conexión). */
function usePinLogin(): boolean {
  const q = useQuery({
    queryKey: ["login-options"],
    queryFn: async () => {
      try {
        const o = await api<{ pin: boolean }>("/api/login/options");
        try {
          localStorage.setItem(LOGIN_OPTIONS, JSON.stringify(o));
        } catch {}
        return o;
      } catch {
        try {
          return JSON.parse(localStorage.getItem(LOGIN_OPTIONS) ?? "") as { pin: boolean };
        } catch {
          return { pin: false };
        }
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  return q.data?.pin ?? false;
}

/**
 * Si no hay sesión: usuario (o email) y contraseña. Con el PIN prendido, en un dispositivo
 * habilitado se entra con PIN.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const session = useSessionQuery();
  const pinLogin = usePinLogin();
  const [screen, setScreen] = useState<"pin" | "password" | null>(null);
  if (session.status === "loading") {
    return (
      <div className="p-6">
        <SkeletonList />
      </div>
    );
  }
  if (session.status === "anonymous") {
    const pinHere = pinLogin && session.hasDevice;
    const usePin = pinHere && (screen === "pin" || screen === null);
    return usePin ? (
      <LockScreen onPassword={() => setScreen("password")} />
    ) : (
      <LoginPage onLockScreen={pinHere ? () => setScreen("pin") : undefined} />
    );
  }
  const { me } = session;
  if (me.setupNeeded && me.member.role === "owner")
    return <SetupBusinessPage ownerName={me.member.name} />;
  return (
    <SessionProvider me={me}>
      <SyncOnLogin me={me} />
      <ResetWatcher />
      <IdleLock me={me} onPassword={() => setScreen("password")} />
      {me.needsPin && <SetPinPrompt memberId={me.member.id} name={me.member.name} />}
      <LiveShell
        base={{
          businessName: me.business?.name ?? "Mostrador",
          user: { name: me.member.name },
          visibleModules: modulesFor(me),
        }}
      >
        {children}
      </LiveShell>
    </SessionProvider>
  );
}

const IDLE_MS = 5 * 60_000;

/**
 * En un dispositivo habilitado, la sesión se bloquea sola tras unos minutos sin uso (nunca en
 * el medio de una venta). Con el PIN prendido se vuelve con PIN; apagado, con la contraseña
 * de quien estaba. "Cambiar de usuario" abre la misma pantalla.
 */
function IdleLock({ me, onPassword }: { me: Me; onPassword: () => void }) {
  const lock = useLockState();
  const signOut = useSignOut();
  const pin = me.pinEnabled ?? false;
  useEffect(() => {
    const { pinToken, deviceToken } = credentials.get();
    if (pin ? !pinToken : !deviceToken) return;
    const fire = () => !isSaleInProgress() && lockScreen.open("idle");
    let timer = setTimeout(fire, IDLE_MS);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(fire, IDLE_MS);
    };
    const events = ["keydown", "pointerdown", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, reset);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, reset);
    };
  }, [pin]);
  if (!lock) return null;
  // Bloqueada por inactividad, solo se destraba con el PIN o la contraseña: no hay "Volver".
  if (pin)
    return (
      <LockScreen
        onCancel={lock === "switch" ? () => lockScreen.close() : undefined}
        onPassword={() => {
          // Directo al email: sin pasar otra vez por "¿Quién sos?" (ronda 3).
          onPassword();
          lockScreen.close();
          void signOut();
        }}
      />
    );
  return (
    <SwitchUser
      current={lock === "idle" ? { id: me.member.id, name: me.member.name } : null}
      onDone={() => lockScreen.close()}
      onCancel={lock === "switch" ? () => lockScreen.close() : undefined}
    />
  );
}

/**
 * "Restablecer negocio" desde otro dispositivo: cuando baja el ajuste "reset", este vacía su
 * copia local (ventas y cola de prueba incluidas) y vuelve a bajar todo.
 */
function ResetWatcher() {
  const { version } = useSyncStatus();
  // biome-ignore lint/correctness/useExhaustiveDependencies: se revisa después de cada sincronización
  useEffect(() => {
    void (async () => {
      const db = localDb();
      const at = ((await db.settings.get("reset"))?.value as { at?: string } | undefined)?.at;
      if (!at) return;
      const seen = await db.getMeta<string>("reset.seen");
      if (seen === at) return;
      // Un dispositivo que se instaló después del restablecimiento no tiene nada viejo.
      if (seen !== undefined || (await db.sales.count()) > 0) {
        await clearLocalData();
        await syncEngine().kick();
      }
      await db.setMeta("reset.seen", at);
    })();
  }, [version]);
  return null;
}

/**
 * Al entrar alguien, sincroniza. Si cambia lo que puede ver (costos), la copia local se
 * vuelve a bajar entera para no dejar a la vista lo que no le corresponde.
 */
function SyncOnLogin({ me }: { me: Me }) {
  const seesCosts = me.permissions.view_costs === "allow";
  useEffect(() => {
    void (async () => {
      const db = localDb();
      const viewer = seesCosts ? "costs" : "no-costs";
      if ((await db.getMeta<string>("sync.viewer")) !== viewer) {
        await db.transaction("rw", [...PULL_TABLES.map((t) => db[t]), db.meta], async () => {
          for (const t of PULL_TABLES) await db[t].clear();
          await db.meta.delete("sync.cursor");
          await db.setMeta("sync.viewer", viewer);
        });
      }
      await syncEngine().kick();
      await primeSaleNumbers();
    })();
  }, [seesCosts]);
  return null;
}
