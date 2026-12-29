import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { credentials } from "../../data/api";
import { lockScreen } from "../lock";
import { useSessionExpired } from "../sessionExpired";

/** Franja fija cuando la sesión venció: lo cargado se conserva y se vuelve a entrar desde acá. */
export function SessionExpiredBar() {
  const expired = useSessionExpired();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const device = Boolean(credentials.get().deviceToken);
  // En la Mac con PIN, la pantalla de "¿Quién sos?" aparece sola: nadie sigue trabajando sin sesión.
  useEffect(() => {
    if (expired && device) lockScreen.open("switch");
  }, [expired, device]);
  if (!expired) return null;
  return (
    <div role="alert" className="pui-banner pui-banner--warn shrink-0">
      <span>Tu sesión venció. Lo que cargaste sigue acá: entrá de nuevo para guardarlo.</span>
      <button
        type="button"
        className="min-h-11 lg:min-h-8"
        onClick={() => {
          if (device) return lockScreen.open();
          // Sin dispositivo habilitado (el celular del dueño): la pantalla de entrar con email.
          qc.setQueryData(["me"], null);
          navigate("/");
        }}
      >
        Entrar de nuevo
      </button>
    </div>
  );
}
