import { credentials } from "../data/api";

/** Con qué volvió la persona de la cuenta Patio (?patio=…). Lo desconocido no se muestra. */
const RESULT: Record<string, string | null> = {
  unir: null,
  error: "No pudimos entrar con tu cuenta Patio. Probá de nuevo.",
  vencido: "El ingreso con Patio venció. Probá de nuevo.",
  inactivo: "Tu usuario está desactivado. Hablá con el dueño.",
  "sin-dueno": "Primero creá la cuenta del dueño. Después vas a poder entrar con Patio.",
};

export type PatioReturn = { link: boolean; error: string | null };

export function patioReturn(): PatioReturn {
  const v = new URLSearchParams(location.search).get("patio") ?? "";
  return { link: v === "unir", error: (Object.hasOwn(RESULT, v) && RESULT[v]) || null };
}

/** Saca ?patio= de la dirección: recargar no repite el aviso ni vuelve a pedir los datos. */
export function clearPatioReturn() {
  const url = new URL(location.href);
  if (!url.searchParams.has("patio")) return;
  url.searchParams.delete("patio");
  history.replaceState(history.state, "", url);
}

/**
 * Enlace que empieza el ingreso y después vuelve a la pantalla donde estaba. En un dispositivo
 * habilitado (lo usan varios) o al cambiar de persona, Patio pide la clave aunque haya quedado
 * abierta la cuenta de otro.
 */
export function patioLoginUrl(opts: { other?: boolean } = {}): string {
  const here = new URL(location.href);
  here.searchParams.delete("patio");
  const query = new URLSearchParams({ volver: here.pathname + here.search });
  if (opts.other || credentials.get().deviceToken) query.set("otra", "1");
  return `/api/patio/login?${query}`;
}
