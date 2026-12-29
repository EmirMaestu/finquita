import { type ReactNode, useSyncExternalStore } from "react";
import { Button } from "./Button";
import { Overlay } from "./Overlay";

type Request = {
  /** La pregunta, con el nombre de lo que se toca: "¿Cancelar el pedido 0042?". */
  title: string;
  /** Qué pasa si dice que sí, sobre todo si no se puede deshacer. */
  body?: ReactNode;
  /** El verbo del botón: "Cancelar el pedido", no "Aceptar". */
  confirm: string;
  cancel?: string;
  /** Rojo: borra o anula algo. */
  danger?: boolean;
};

let current: (Request & { resolve: (ok: boolean) => void }) | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** Pregunta antes de algo que cuesta deshacer. Devuelve true si se confirmó. */
export function askConfirm(r: Request): Promise<boolean> {
  return new Promise((resolve) => {
    current?.resolve(false);
    current = { ...r, resolve };
    emit();
  });
}

function useRequest() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => current,
  );
}

/** La ventana de las preguntas: una sola para toda la app (la monta el marco). */
export function Confirmer() {
  const r = useRequest();
  if (!r) return null;
  const finish = (ok: boolean) => {
    current = null;
    emit();
    r.resolve(ok);
  };
  return (
    <Overlay
      label={r.title}
      size="sm"
      top
      onDismiss={() => finish(false)}
      onEscape={() => finish(false)}
    >
      <div className="pui-modal__grip" aria-hidden />
      <div className="pui-modal__head">
        <h2 className="pui-modal__title text-balance">{r.title}</h2>
      </div>
      <div className="pui-modal__body text-texto-medio">{r.body}</div>
      <div className="pui-modal__foot">
        <Button variant="outline" onClick={() => finish(false)}>
          {r.cancel ?? "Volver"}
        </Button>
        {/* El foco arranca acá: Enter confirma, Esc vuelve. */}
        <Button variant={r.danger ? "danger" : "primary"} onClick={() => finish(true)} autoFocus>
          {r.confirm}
        </Button>
      </div>
    </Overlay>
  );
}
