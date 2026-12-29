import type { Role } from "@mostrador/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, credentials } from "../../data/api";
import { localDb } from "../../data/db";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Notice, NoticeAction } from "../../ui/Notice";
import { Cover } from "../../ui/Overlay";
import { PinPad } from "../../ui/PinPad";
import { SkeletonList } from "../../ui/States";
import { AuthLayout, PeopleList } from "./AuthLayout";

type Person = { id: string; name: string; role: Role; hasPin: boolean };

/**
 * Cambio rápido de usuario en un dispositivo habilitado: se elige la persona y se tipea su PIN.
 * Sin conexión, la lista sale de la copia local.
 */
export function LockScreen({
  onPassword,
  onCancel,
}: {
  onPassword?: () => void;
  onCancel?: () => void;
}) {
  const qc = useQueryClient();
  const people = useQuery({
    queryKey: ["pin-members"],
    queryFn: async () => {
      try {
        return await api<Person[]>("/api/pin/members");
      } catch (err) {
        const local = (await localDb().members.toArray()) as unknown as Person[];
        if (local.length)
          return local.filter((p) => (p as unknown as { active: boolean }).active !== false);
        throw err;
      }
    },
  });
  const [who, setWho] = useState<Person | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (pin: string) => {
    if (!who) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string }>("/api/pin/login", { body: { memberId: who.id, pin } });
      credentials.setPin(r.token);
      await qc.invalidateQueries({ queryKey: ["me"] });
      onCancel?.();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Sin conexión: no se pudo verificar el PIN.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (who)
    return (
      <Cover label={`Hola, ${who.name}`}>
        <div className="grid min-h-full place-items-center px-5 py-8">
          <PinPad
            badge={<Avatar name={who.name} size="xl" />}
            title={`Hola, ${who.name}`}
            subtitle="Tipeá tu PIN"
            onSubmit={submit}
            onCancel={() => {
              setWho(null);
              setError(null);
            }}
            cancelLabel="Es otra persona"
            error={error}
            busy={busy}
          />
        </div>
      </Cover>
    );
  return (
    <AuthLayout cover title="¿Quién sos?" detail="Elegí tu nombre y poné tu PIN.">
      {people.isLoading && <SkeletonList rows={4} />}
      {people.isError && (
        <Notice
          tone="error"
          role="alert"
          action={<NoticeAction onClick={() => void people.refetch()}>Reintentar</NoticeAction>}
        >
          {/* Sin internet no es lo mismo que un dispositivo sin habilitar. */}
          {people.error instanceof ApiError
            ? "Este dispositivo no está habilitado. Pedile al dueño que lo habilite."
            : "Sin conexión: no pudimos traer la lista de personas."}
        </Notice>
      )}
      {(people.data?.length ?? 0) > 0 && (
        <PeopleList
          people={(people.data ?? []).map((p) => ({
            ...p,
            disabled: p.hasPin ? undefined : "Todavía no tiene PIN",
          }))}
          onPick={(p) => setWho(people.data?.find((x) => x.id === p.id) ?? null)}
        />
      )}
      {(onPassword || onCancel) && (
        <div className="flex flex-wrap justify-center gap-2">
          {onCancel && (
            <Button variant="outline" onClick={onCancel}>
              Volver
            </Button>
          )}
          {onPassword && (
            <Button variant="ghost" onClick={onPassword}>
              Entrar con email
            </Button>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
