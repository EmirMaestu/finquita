import { type Grant, type Permission, pinByRole, type Role } from "@mostrador/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";
import { ApiError, api, credentials, markSessionKnown, OfflineError } from "../data/api";

export type Me = {
  business: { name: string; address?: string | null; city?: string | null };
  member: { id: string; name: string; role: Role; email: string | null; username?: string | null };
  permissions: Record<Permission, Grant>;
  device: { id: string; name: string; registerId: string | null } | null;
  via: "password" | "pin";
  /** Instalación nueva: falta cargar el negocio. */
  setupNeeded?: boolean;
  /** "PIN en el mostrador" (Ajustes > Funciones): apagado por defecto. */
  pinEnabled?: boolean;
  /** PIN prendido y la persona todavía no tiene el suyo: se le pide que lo defina. */
  needsPin?: boolean;
};

export type Session =
  | { status: "loading" }
  | { status: "anonymous"; hasDevice: boolean }
  | { status: "ready"; me: Me; offline: boolean };

const CACHE = "mostrador.me";

function cachedMe(): Me | null {
  try {
    const raw = localStorage.getItem(CACHE);
    return raw ? (JSON.parse(raw) as Me) : null;
  } catch {
    return null;
  }
}

/** Quién está usando la app. Sin conexión, usa la última sesión conocida. */
export function useSessionQuery(): Session {
  const q = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        const me = await api<Me>("/api/me");
        markSessionKnown(true);
        try {
          localStorage.setItem(CACHE, JSON.stringify(me));
        } catch {}
        return { me, offline: false };
      } catch (err) {
        if (err instanceof OfflineError) {
          const me = cachedMe();
          if (me) return { me, offline: true };
        }
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  if (q.isPending) return { status: "loading" };
  if (q.isError || !q.data)
    return { status: "anonymous", hasDevice: Boolean(credentials.get().deviceToken) };
  return { status: "ready", me: q.data.me, offline: q.data.offline };
}

const SessionContext = createContext<Me | null>(null);

export function SessionProvider({ me, children }: { me: Me | null; children: ReactNode }) {
  const qc = useQueryClient();
  const last = useRef<string | null>(null);
  const memberId = me?.member.id ?? null;
  // Al cambiar de persona, lo que la anterior tenía en pantalla (avisos, reportes, costos)
  // no queda en memoria para la siguiente (ronda 3: la cajera vio el aviso del dueño).
  useEffect(() => {
    if (last.current && memberId && last.current !== memberId)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    last.current = memberId;
  }, [memberId, qc]);
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}

export function useMe(): Me | null {
  return useContext(SessionContext);
}

/** Qué puede hacer la persona: "allow", "pin", "notice", "deny", "approval" u "own". */
export function useGrant(perm: Permission): Grant {
  const me = useMe();
  return me?.permissions[perm] ?? "deny";
}

export function useCan(perm: Permission): boolean {
  const g = useGrant(perm);
  return g !== "deny";
}

/** El PIN está prendido en este local. */
export function usePinEnabled(): boolean {
  return useMe()?.pinEnabled ?? false;
}

/**
 * Su rol lo hacía con PIN (o con aviso) y el dueño se lo quitó: el botón se ve con candado
 * y dice "Pedile a un encargado" (spec-cambios C1).
 */
export function useTakenAway(perm: Permission): boolean {
  const me = useMe();
  if (!me) return false;
  return me.permissions[perm] === "deny" && pinByRole(me.member.role, perm);
}

/** Cierra la sesión (con PIN o la cuenta) y vuelve al ingreso. */
export function useSignOut() {
  const qc = useQueryClient();
  return async () => {
    const { pinToken } = credentials.get();
    if (pinToken) {
      await api("/api/pin/logout", { method: "POST", body: {} }).catch(() => {});
      credentials.setPin(null);
    } else {
      await api("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => {});
    }
    try {
      localStorage.removeItem(CACHE);
    } catch {}
    await qc.invalidateQueries({ queryKey: ["me"] });
  };
}
