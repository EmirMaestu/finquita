import { ROLE_LABEL, type Role } from "@mostrador/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ApiError, api, credentials, OfflineError } from "../../data/api";
import { localDb } from "../../data/db";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";

type Person = { id: string; name: string; role: Role; active?: boolean; hasPassword?: boolean };

/**
 * Cambio de usuario con el PIN apagado: se elige la persona y se pone su contraseña.
 * Con `current`, es el bloqueo por inactividad: pide la contraseña de quien estaba.
 */
export function SwitchUser({
  current,
  onDone,
  onCancel,
}: {
  current?: { id: string; name: string } | null;
  onDone: () => void;
  /** Sin esto (bloqueo por inactividad) no hay "Volver": hay que entrar. */
  onCancel?: () => void;
}) {
  const qc = useQueryClient();
  const people = useQuery({
    queryKey: ["switch-members"],
    queryFn: async () =>
      ((await localDb().members.toArray()) as unknown as Person[]).filter(
        (p) => p.active !== false && p.hasPassword !== false,
      ),
  });
  const [who, setWho] = useState<{ id: string; name: string } | null>(current ?? null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!who) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/login", { body: { memberId: who.id, password } });
      credentials.setPin(null);
      setPassword("");
      await qc.invalidateQueries({ queryKey: ["me"] });
      onDone();
    } catch (err) {
      if (err instanceof OfflineError)
        setError("Sin conexión: para cambiar de usuario hace falta internet.");
      else setError(err instanceof ApiError ? err.message : "No pudimos entrar. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-fondo p-4">
      {who ? (
        <form
          onSubmit={submit}
          className="flex w-full max-w-sm flex-col gap-4 rounded-card border border-borde bg-superficie p-6 shadow-xl"
        >
          <h1 className="m-0 text-[22px] font-semibold">Hola, {who.name}</h1>
          <TextField
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-peligro-suave px-3 py-2 text-[13px] font-semibold text-peligro"
            >
              {error}
            </div>
          )}
          <Button type="submit" size="lg" disabled={busy || !password}>
            Entrar
          </Button>
          <button
            type="button"
            className="text-sm font-semibold text-texto-suave"
            onClick={() => {
              setWho(null);
              setError(null);
              setPassword("");
            }}
          >
            Es otra persona
          </button>
        </form>
      ) : (
        <div className="flex w-full max-w-md flex-col gap-4">
          <h1 className="m-0 text-center text-[22px] font-semibold">¿Quién va a usar la caja?</h1>
          <div className="grid grid-cols-2 gap-3">
            {(people.data ?? []).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setWho(p)}
                className={cx(
                  "flex min-h-24 flex-col items-center justify-center gap-1 rounded-card border border-borde bg-superficie p-3 hover:border-primario",
                )}
              >
                <span className="inline-flex size-11 items-center justify-center rounded-full bg-acento-suave text-lg font-semibold">
                  {p.name.charAt(0)}
                </span>
                <span className="font-semibold">{p.name}</span>
                <span className="text-xs text-texto-suave">{ROLE_LABEL[p.role]}</span>
              </button>
            ))}
          </div>
          {onCancel && (
            <button
              type="button"
              className="h-12 text-sm font-semibold text-texto-suave"
              onClick={onCancel}
            >
              Volver
            </button>
          )}
        </div>
      )}
    </div>
  );
}
