import { useQuery } from "@tanstack/react-query";
import { api } from "../data/api";

const LOGIN_OPTIONS = "mostrador.loginOptions";

type LoginOptions = { pin: boolean; patio: boolean };
const NO_OPTIONS: LoginOptions = { pin: false, patio: false };

/** Cómo se entra acá: con PIN (se recuerda para abrir sin conexión) y con la cuenta Patio. */
export function useLoginOptions(): LoginOptions {
  const q = useQuery({
    queryKey: ["login-options"],
    queryFn: async () => {
      try {
        const o = await api<LoginOptions>("/api/login/options");
        try {
          localStorage.setItem(LOGIN_OPTIONS, JSON.stringify(o));
        } catch {}
        return o;
      } catch {
        try {
          // Patio necesita internet: sin respuesta, no se ofrece.
          const saved = JSON.parse(localStorage.getItem(LOGIN_OPTIONS) ?? "") as LoginOptions;
          return { ...saved, patio: false };
        } catch {
          return NO_OPTIONS;
        }
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  return q.data ?? NO_OPTIONS;
}
