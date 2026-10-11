import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api } from "../../data/api";
import { PinPad } from "../../ui/PinPad";

/**
 * Con el PIN recién prendido, a quien no tiene PIN se le pide que lo defina al entrar
 * (spec-cambios C1). Se puede dejar para después.
 */
export function SetPinPrompt({ memberId, name }: { memberId: string; name: string }) {
  const qc = useQueryClient();
  const [later, setLater] = useState(false);
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (later) return null;

  const submit = async (pin: string) => {
    if (!first) {
      setFirst(pin);
      setError(null);
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setError("No coinciden. Empezá de nuevo.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/members/${memberId}/pin`, { method: "PUT", body: { pin } });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setFirst(null);
      setError(err instanceof ApiError ? err.message : "Sin conexión: probá de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(31,27,22,.6)] p-4">
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-borde bg-superficie px-5 py-6 shadow-xl">
        <PinPad
          key={first ? "repeat" : "first"}
          title={first ? "Repetí tu PIN" : `${name}, definí tu PIN`}
          subtitle="El dueño prendió el PIN: lo vas a usar para entrar y autorizar en el mostrador."
          onSubmit={(p) => void submit(p)}
          onCancel={() => setLater(true)}
          error={error}
          busy={busy}
        />
      </div>
    </div>
  );
}
