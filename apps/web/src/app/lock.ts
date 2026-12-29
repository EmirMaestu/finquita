import { useSyncExternalStore } from "react";

/**
 * Pantalla de cambio de usuario abierta o cerrada. "idle": la abrió el bloqueo por
 * inactividad (no se puede volver sin entrar); "switch": la pidió la persona.
 */
type LockState = null | "idle" | "switch";
let state: LockState = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export const lockScreen = {
  open(reason: "idle" | "switch" = "switch") {
    state = reason;
    emit();
  },
  close() {
    state = null;
    emit();
  },
};

export function useLockState(): LockState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

export function useLockScreen(): boolean {
  return useLockState() !== null;
}
