import { Check, CircleAlert, Info } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { cx } from "./cx";

export type Toast = {
  id: number;
  text: string;
  tone?: "ok" | "error" | "info";
  action?: { label: string; run: () => void };
  ms?: number;
};

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** Aviso en pantalla ("Agregado: Yerba 1 kg"), con Deshacer opcional. */
export function toast(t: Omit<Toast, "id">): number {
  const id = ++seq;
  toasts = [...toasts.slice(-2), { ...t, id }];
  emit();
  return id;
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
    () => toasts,
  );
}

function ToastItem({ t }: { t: Toast }) {
  useEffect(() => {
    // Con una acción ("Deshacer", "Cargarlo") hace falta tiempo para llegar a tocarla.
    const timer = setTimeout(() => dismissToast(t.id), t.ms ?? (t.action ? 6000 : 2500));
    return () => clearTimeout(timer);
  }, [t.id, t.ms, t.action]);
  const Icon = t.tone === "error" ? CircleAlert : t.tone === "info" ? Info : Check;
  return (
    <div role="status" className={cx("pui-toast", t.tone === "error" && "pui-toast--danger")}>
      <Icon aria-hidden />
      <span className="pui-toast__text">{t.text}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.action?.run();
            dismissToast(t.id);
          }}
          className="pui-toast__action min-h-11 lg:min-h-8"
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

export function Toaster() {
  const list = useToasts();
  return (
    <div className="pui-toaster">
      {list.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </div>
  );
}
