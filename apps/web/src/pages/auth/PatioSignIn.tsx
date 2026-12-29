import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { clearPatioReturn, patioLoginUrl } from "../../app/patio";
import { ApiError, api, OfflineError } from "../../data/api";
import { Button, type ButtonVariant, buttonClass } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { PasswordInput } from "../../ui/PasswordInput";
import { AuthError, AuthLayout } from "./AuthLayout";

/** "Entrar con Patio". Es un enlace: sale de la app y vuelve con la sesión abierta. */
export function PatioButton({
  label = "Entrar con Patio",
  variant,
  other,
  onOffline,
}: {
  label?: string;
  variant?: ButtonVariant;
  /** Pide la clave aunque haya una cuenta Patio abierta. */
  other?: boolean;
  onOffline: (message: string) => void;
}) {
  return (
    <a
      href={patioLoginUrl({ other })}
      className={buttonClass({ variant, size: "lg" })}
      onClick={(e) => {
        if (navigator.onLine) return;
        e.preventDefault();
        onOffline("Sin conexión. Para entrar con Patio hace falta internet.");
      }}
    >
      {label}
    </a>
  );
}

/** Primera vez con Patio: demuestra su usuario de siempre y queda unido. */
export function PatioLinkPage({ email, onCancel }: { email: string; onCancel: () => void }) {
  const qc = useQueryClient();
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/patio/unir", { body: { identifier: user.trim(), password } });
      clearPatioReturn();
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      if (err instanceof OfflineError) setError("Sin conexión. Para entrar hace falta internet.");
      else setError(err instanceof ApiError ? err.message : "No pudimos entrar. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Uní tu usuario"
      detail={
        <>
          Entraste a Patio como <strong className="pui-strong break-words">{email}</strong>. Poné
          por única vez tu usuario y contraseña de este almacén. Después entrás solo con Patio.
        </>
      }
      onSubmit={submit}
    >
      <div className="pui-form">
        <TextField
          label="Usuario o email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={user}
          onChange={(e) => setUser(e.target.value)}
          required
        />
        <PasswordInput
          label="Contraseña"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          hint="Si no la tenés, pedísela al dueño."
        />
        <AuthError>{error}</AuthError>
        <Button type="submit" size="lg" busy={busy} busyLabel="Uniendo…">
          Unir y entrar
        </Button>
        <PatioButton label="Usar otra cuenta Patio" variant="outline" other onOffline={setError} />
        <button
          type="button"
          className="pui-link min-h-11 justify-self-center"
          onClick={() => {
            clearPatioReturn();
            onCancel();
          }}
        >
          Volver
        </button>
      </div>
    </AuthLayout>
  );
}
