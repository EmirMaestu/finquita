import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { useLocation, useNavigate, useRouteError } from "react-router";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/States";

/** Una pantalla que se rompió: la app sigue en pie y se puede volver a probar o salir de ahí. */
export function CrashScreen() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const qc = useQueryClient();
  useEffect(() => {
    // El detalle queda en la consola, para quien lo revise.
    console.error("Se rompió la pantalla", pathname, error);
  }, [error, pathname]);
  return (
    <main role="alert" className="grid min-h-[60dvh] place-items-center p-6">
      <EmptyState
        icon={<RefreshCw />}
        title="Esta pantalla no se pudo abrir"
        body="Lo que vendiste y cargaste está guardado. Probá de nuevo; si sigue, avisale al dueño."
        action={
          <>
            <Button variant="outline" onClick={() => navigate("/inicio")}>
              Ir a Inicio
            </Button>
            <Button
              onClick={() => {
                qc.clear();
                location.reload();
              }}
            >
              Probar de nuevo
            </Button>
          </>
        }
      />
    </main>
  );
}
