import type { Role } from "@mostrador/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ApiError, api, credentials, OfflineError } from "../../data/api";
import { localDb } from "../../data/db";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { PasswordInput } from "../../ui/PasswordInput";
import { EmptyState, SkeletonList } from "../../ui/States";
import { AuthError, AuthLayout, PeopleList } from "./AuthLayout";
import { PatioButton } from "./PatioSignIn";

type Person = { id: string; name: string; role: Role; active?: boolean; hasPassword?: boolean };

/**
 * Cambio de usuario con el PIN apagado: se elige la persona y se pone su contraseña.
 * Con `current`, es el bloqueo por inactividad: pide la contraseña de quien estaba.
 */
export function SwitchUser({
  current,
  patio,
  onDone,
  onCancel,
}: {
  current?: { id: string; name: string } | null;
  /** Se puede entrar con la cuenta Patio. */
  patio?: boolean;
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

  if (who)
    return (
      <AuthLayout
        cover
        mark={<Avatar name={who.name} size="xl" />}
        title={`Hola, ${who.name}`}
        detail={
          current?.id === who.id
            ? "La pantalla se bloqueó por inactividad. Entrá de nuevo para seguir donde estabas."
            : patio
              ? "Entrá con tu contraseña o con Patio."
              : "Poné tu contraseña."
        }
        onSubmit={submit}
      >
        <div className="pui-form">
          <PasswordInput
            label="Contraseña"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <AuthError>{error}</AuthError>
          <Button type="submit" size="lg" busy={busy} busyLabel="Entrando…" disabled={!password}>
            Entrar
          </Button>
          {patio && <PatioButton variant="outline" other onOffline={setError} />}
          <Button
            variant="ghost"
            onClick={() => {
              setWho(null);
              setError(null);
              setPassword("");
            }}
          >
            Es otra persona
          </Button>
        </div>
      </AuthLayout>
    );
  return (
    <AuthLayout cover title="¿Quién va a usar la caja?">
      {people.isLoading ? (
        <SkeletonList rows={4} />
      ) : people.data?.length ? (
        <PeopleList people={people.data} onPick={(p) => setWho(p)} />
      ) : (
        <EmptyState
          small
          icon={<Users />}
          title="Nadie más tiene contraseña"
          body="El dueño se la pone a cada uno en Ajustes › Usuarios."
        />
      )}
      {patio && (
        <PatioButton label="Entrar con Patio" variant="outline" other onOffline={setError} />
      )}
      <AuthError>{error}</AuthError>
      {onCancel && (
        <Button variant={patio ? "ghost" : "outline"} onClick={onCancel}>
          Volver
        </Button>
      )}
    </AuthLayout>
  );
}
