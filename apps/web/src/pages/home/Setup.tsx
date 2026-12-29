import { BUSINESS_KINDS, businessKind, PROVINCES } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck, PlayCircle } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, api } from "../../data/api";
import { syncEngine } from "../../sync";
import { IconBubble } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { SelectField, TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Progress } from "../../ui/Progress";
import { Sheet } from "../../ui/Sheet";
import { AuthError, AuthLayout } from "../auth/AuthLayout";

export type SetupStatus = {
  steps: {
    key: string;
    done: boolean;
    title: string;
    detail?: string;
    action: string;
    path: string;
  }[];
  done: number;
  total: number;
  hasSales: boolean;
  dismissed: boolean;
  /** La bienvenida: null mientras no eligió. */
  welcome?: "tutorial" | "videos" | "skipped" | null;
  businessKind?: string | null;
};

/** Primer uso: después de crear la cuenta, los datos del negocio (y queda la Caja 1). */
export function SetupBusinessPage({ ownerName }: { ownerName: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: "",
    kind: "",
    province: "",
    address: "",
    city: "",
    taxCondition: "",
  });
  const kind = businessKind(f.kind);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api("/api/setup/business", {
        body: {
          name: f.name.trim(),
          kind: f.kind || null,
          province: f.province || null,
          address: f.address.trim() || null,
          city: f.city.trim() || null,
          taxCondition: f.taxCondition || null,
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
    onError: (e) => setError(e instanceof ApiError ? e.message : "No se pudo guardar."),
  });
  return (
    <AuthLayout
      title={`¡Hola, ${ownerName.split(" ")[0]}!`}
      detail="Contanos de tu almacén. Después lo podés cambiar en Ajustes."
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="pui-form">
        <TextField
          label="Nombre del negocio"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          placeholder="Almacén La Esquina"
          autoFocus
        />
        <SelectField
          label="Rubro"
          value={f.kind}
          onChange={(e) => setF({ ...f, kind: e.target.value })}
          hint={
            kind?.categories.length
              ? `Te cargamos estas categorías: ${kind.categories.join(", ")}.`
              : "Con el rubro te dejamos las categorías armadas."
          }
        >
          <option value="">Elegí el rubro</option>
          {BUSINESS_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </SelectField>
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Provincia"
            value={f.province}
            onChange={(e) => setF({ ...f, province: e.target.value })}
          >
            <option value="">Elegí</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Localidad"
            value={f.city}
            onChange={(e) => setF({ ...f, city: e.target.value })}
            placeholder="Godoy Cruz"
          />
        </div>
        <TextField
          label="Dirección"
          value={f.address}
          onChange={(e) => setF({ ...f, address: e.target.value })}
          placeholder="San Martín 1234"
        />
        <SelectField
          label="Condición fiscal"
          value={f.taxCondition}
          onChange={(e) => setF({ ...f, taxCondition: e.target.value })}
        >
          <option value="">Después</option>
          <option value="monotributo">Monotributo</option>
          <option value="responsable_inscripto">Responsable inscripto</option>
        </SelectField>
        <AuthError>{error}</AuthError>
        <Button
          type="submit"
          size="lg"
          disabled={!f.name.trim()}
          busy={save.isPending}
          busyLabel="Guardando…"
        >
          Empezar
        </Button>
      </div>
    </AuthLayout>
  );
}

/** Videos cortos de ayuda (todavía no hay ninguno publicado: se suman acá). */
const VIDEOS: { title: string; minutes: number; url: string | null }[] = [
  { title: "Cargar productos con la pistola (Modo carga)", minutes: 2, url: null },
  { title: "Vender y cobrar con el teclado", minutes: 2, url: null },
  { title: "Abrir y cerrar la caja", minutes: 2, url: null },
  { title: "Pedidos a proveedores por WhatsApp", minutes: 3, url: null },
];

/**
 * Bienvenida (spec-cambios C2): tutorial interactivo en el negocio real, videos u omitir.
 * Vive en Inicio: nunca le saca el foco al buscador de Vender.
 */
export function Welcome() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [videos, setVideos] = useState(false);
  const choose = useMutation({
    mutationFn: (choice: "tutorial" | "videos" | "skipped") =>
      api("/api/setup/welcome", { body: { choice } }),
    onSuccess: async (_r, choice) => {
      await qc.invalidateQueries({ queryKey: ["setup"] });
      // Vender se entera por la copia local de los ajustes.
      void syncEngine().kick();
      if (choice === "tutorial") navigate("/vender");
    },
  });
  const cats = useQuery({
    queryKey: ["categories-welcome"],
    queryFn: () => api<{ name: string; parentId: string | null }[]>("/api/categories"),
  });
  const top = (cats.data ?? []).filter((c) => !c.parentId).map((c) => c.name);
  return (
    <Card label="Bienvenida" tone="brand">
      <div className="flex flex-col gap-2">
        <h2 className="pui-title">¡Te damos la bienvenida a Mostrador!</h2>
        {top.length > 0 && (
          <p className="pui-text">
            Te dejamos listas las categorías de tu rubro: <strong>{top.join(", ")}</strong>. Las
            podés cambiar cuando quieras.
          </p>
        )}
        <p className="pui-text">
          ¿Cómo querés arrancar? El tutorial te acompaña a cargar un producto y hacer la primera
          venta, en tu negocio de verdad.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => choose.mutate("tutorial")} disabled={choose.isPending}>
          Hacer el tutorial
        </Button>
        <Button
          variant="outline"
          icon={<PlayCircle />}
          onClick={() => {
            setVideos(true);
            choose.mutate("videos");
          }}
        >
          Ver videos
        </Button>
        <Button variant="ghost" onClick={() => choose.mutate("skipped")}>
          Omitir
        </Button>
      </div>
      {videos && (
        <Sheet open onClose={() => setVideos(false)} title="Videos de ayuda">
          <List divided label="Videos">
            {VIDEOS.map((v) => (
              <Row
                key={v.title}
                leading={<IconBubble icon={PlayCircle} tone="neutro" />}
                title={v.title}
                trailing={
                  v.url ? (
                    <a href={v.url} target="_blank" rel="noreferrer" className="pui-link">
                      {v.minutes} min
                    </a>
                  ) : (
                    <Chip>Próximamente</Chip>
                  )
                }
              />
            ))}
          </List>
          <p className="pui-text text-texto-suave">
            Mientras tanto, el tutorial te guía paso a paso en tu negocio.
          </p>
          <Button
            onClick={() => {
              setVideos(false);
              choose.mutate("tutorial");
            }}
          >
            Hacer el tutorial
          </Button>
        </Sheet>
      )}
    </Card>
  );
}

/** Primeros pasos: la checklist que reemplaza al panel mientras no hay ventas. */
export function FirstSteps({ status }: { status: SetupStatus }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () => api("/api/setup/dismiss", { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["setup"] }),
  });
  return (
    <Card
      title="Primeros pasos"
      action={
        <span className="text-sm text-texto-suave">
          {status.done} de {status.total}
        </span>
      }
    >
      <Progress label="Avance" value={status.done} max={status.total} />
      <ul className="m-0 flex list-none flex-col p-0">
        {status.steps.map((s) => (
          <li key={s.key} className="flex min-h-16 items-start gap-3.5 py-3 sm:items-center">
            {s.done ? (
              <CircleCheck size={24} className="shrink-0 text-exito" aria-label="Hecho" />
            ) : (
              <Circle size={24} className="shrink-0 text-texto-apagado" aria-label="Pendiente" />
            )}
            <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3.5">
              <span className="min-w-0 flex-1">
                <span className={s.done ? "text-texto-suave" : "font-semibold"}>{s.title}</span>
                {s.detail && !s.done && (
                  <span className="block text-sm text-texto-suave">{s.detail}</span>
                )}
              </span>
              {!s.done && (
                <Button variant="secondary" size="sm" onClick={() => navigate(s.path)}>
                  {s.action}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => navigate("/vender")}>Empezar a vender</Button>
        <Button variant="ghost" onClick={() => dismiss.mutate()}>
          Ocultar
        </Button>
      </div>
      <p className="text-sm text-texto-suave">
        Lo que no está cargado se da de alta al escanearlo en la venta.
      </p>
    </Card>
  );
}

export function useSetupStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["setup"],
    queryFn: () => api<SetupStatus>("/api/setup/status"),
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
  });
}
