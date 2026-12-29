import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ApiError, api, OfflineError } from "../../data/api";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";

/**
 * Ingreso con usuario (o email) y contraseña: con el PIN apagado, así entran todos.
 * La primera vez, el dueño crea su cuenta con su email.
 */
export function LoginPage({ onLockScreen }: { onLockScreen?: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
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

  return (
    <div className="flex min-h-full items-center justify-center bg-fondo p-4">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-card border border-borde bg-superficie p-6"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-9 items-center justify-center rounded-ui bg-marca text-base font-bold text-sobre-marca">
            M
          </span>
          <span className="text-lg font-semibold">Mostrador</span>
        </div>
        <h1 className="pui-title pui-title--screen">
          {mode === "in" ? "Entrá a tu almacén" : "Creá tu cuenta"}
        </h1>
        {mode === "up" && (
          <TextField
            label="Tu nombre"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <TextField
          label={mode === "up" ? "Email" : "Usuario o email"}
          type={mode === "up" ? "email" : "text"}
          autoComplete={mode === "up" ? "email" : "username"}
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <TextField
          label="Contraseña"
          type="password"
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={mode === "up" ? 8 : undefined}
          required
          hint={mode === "up" ? "Al menos 8 caracteres." : undefined}
        />
        {error && (
          <div
            role="alert"
            className="rounded-ui bg-peligro-suave px-3 py-2 text-sm font-semibold text-peligro"
          >
            {error}
          </div>
        )}
        <Button
          type="submit"
          size="lg"
          busy={busy}
          busyLabel={mode === "in" ? "Entrando…" : "Creando la cuenta…"}
        >
          {mode === "in" ? "Entrar" : "Crear cuenta"}
        </Button>
        <button
          type="button"
          className="text-sm font-semibold text-marca"
          onClick={() => setMode(mode === "in" ? "up" : "in")}
        >
          {mode === "in" ? "¿Primera vez? Creá la cuenta del dueño" : "Ya tengo cuenta"}
        </button>
        {onLockScreen && (
          <button
            type="button"
            className="text-sm font-semibold text-texto-suave"
            onClick={onLockScreen}
          >
            Entrar con PIN
          </button>
        )}
      </form>
    </div>
  );
}
