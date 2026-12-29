import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ApiError, api, OfflineError } from "../../data/api";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { PasswordInput } from "../../ui/PasswordInput";
import { AuthError, AuthLayout } from "./AuthLayout";
import { PatioButton } from "./PatioSignIn";

/**
 * Ingreso con usuario (o email) y contraseña: con el PIN apagado, así entran todos.
 * La primera vez, el dueño crea su cuenta con su email.
 */
export function LoginPage({
  onLockScreen,
  patio,
  patioError = null,
}: {
  onLockScreen?: () => void;
  /** Se puede entrar con la cuenta Patio. */
  patio?: boolean;
  /** Con qué error volvió de Patio. */
  patioError?: string | null;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(patioError);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "up") await api("/api/auth/sign-up/email", { body: { name, email, password } });
      else await api("/api/login", { body: { identifier: email.trim(), password } });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      if (err instanceof OfflineError) setError("Sin conexión. Para entrar hace falta internet.");
      else if (err instanceof ApiError) setError(err.message);
      else setError("No pudimos entrar. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  const up = mode === "up";
  return (
    <AuthLayout
      title={up ? "Creá tu cuenta" : "Entrá a tu almacén"}
      detail={
        up
          ? "Es la cuenta del dueño. A tu equipo lo sumás después, desde Ajustes."
          : patio
            ? "Con tu cuenta Patio, la misma para todas las apps."
            : "Con el usuario que te dieron o con tu email."
      }
      onSubmit={submit}
    >
      <div className="pui-form">
        {patio && !up && (
          <>
            <PatioButton onOffline={setError} />
            <div className="pui-auth__or">o con el usuario que te dieron</div>
          </>
        )}
        {up && (
          <TextField
            label="Tu nombre"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <TextField
          // Otro campo, no el mismo: si no, arranca marcado con el error del anterior.
          key={up ? "email" : "usuario"}
          label={up ? "Email" : "Usuario o email"}
          type={up ? "email" : "text"}
          inputMode={up ? "email" : undefined}
          autoComplete={up ? "email" : "username"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordInput
          label="Contraseña"
          autoComplete={up ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={up ? 8 : undefined}
          required
          hint={up ? "Al menos 8 caracteres." : undefined}
        />
        <AuthError>{error}</AuthError>
        <Button
          type="submit"
          size="lg"
          variant={patio && !up ? "outline" : "primary"}
          busy={busy}
          busyLabel={up ? "Creando la cuenta…" : "Entrando…"}
        >
          {up ? "Crear cuenta" : "Entrar"}
        </Button>
        {onLockScreen && !up && (
          <Button variant="outline" size="lg" onClick={onLockScreen}>
            Entrar con PIN
          </Button>
        )}
        <button
          type="button"
          className="pui-link min-h-11 justify-self-center"
          onClick={() => {
            setMode(up ? "in" : "up");
            setError(null);
            setPassword("");
            // Un usuario no sirve para crear la cuenta: hace falta el email.
            if (!up && !email.includes("@")) setEmail("");
          }}
        >
          {up ? "Ya tengo cuenta" : "¿Primera vez? Creá la cuenta del dueño"}
        </button>
      </div>
    </AuthLayout>
  );
}
