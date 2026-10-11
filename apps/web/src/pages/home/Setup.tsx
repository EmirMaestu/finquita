import { BUSINESS_KINDS, businessKind, PROVINCES } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck, PlayCircle } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, api } from "../../data/api";
import { syncEngine } from "../../sync";
import { Button } from "../../ui/Button";
import { SelectField, TextField } from "../../ui/Field";
import { Sheet } from "../../ui/Sheet";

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
    <div className="grid min-h-full place-items-center bg-fondo p-4">
      <form
        className="flex w-full max-w-md flex-col gap-4 rounded-card border border-borde bg-superficie p-6"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div>
          <h1 className="m-0 text-2xl font-semibold">¡Hola, {ownerName.split(" ")[0]}!</h1>
          <p className="m-0 mt-1 text-sm text-texto-suave">
            Contanos de tu almacén. Después lo podés cambiar en Ajustes.
          </p>
        </div>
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
        {error && (
          <div role="alert" className="text-sm font-semibold text-peligro">
            {error}
          </div>
        )}
        <Button type="submit" size="lg" disabled={!f.name.trim() || save.isPending}>
          Empezar
        </Button>
      </form>
    </div>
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
    <section
      aria-label="Bienvenida"
      className="flex flex-col gap-3 rounded-card border border-primario bg-primario-suave/40 p-5"
    >
      <h2 className="m-0 text-lg font-semibold">¡Bienvenido a Mostrador!</h2>
      {top.length > 0 && (
        <p className="m-0 text-sm">
          Te dejamos listas las categorías de tu rubro: <strong>{top.join(", ")}</strong>. Las podés
          cambiar cuando quieras.
        </p>
      )}
      <p className="m-0 text-sm text-texto-suave">
        ¿Cómo querés arrancar? El tutorial te acompaña a cargar un producto y hacer la primera
        venta, en tu negocio de verdad.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => choose.mutate("tutorial")} disabled={choose.isPending}>
          Hacer el tutorial
        </Button>
        <Button
          variant="secondary"
          icon={<PlayCircle size={18} />}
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
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {VIDEOS.map((v) => (
              <li key={v.title} className="flex items-center gap-3 border-b border-borde py-2">
                <PlayCircle size={20} aria-hidden className="text-texto-suave" />
                <span className="flex-1 text-sm">{v.title}</span>
                {v.url ? (
                  <a
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-semibold"
                  >
                    {v.minutes} min
                  </a>
                ) : (
                  <span className="text-xs text-texto-suave">Próximamente</span>
                )}
              </li>
            ))}
          </ul>
          <p className="m-0 mt-3 text-sm text-texto-suave">
            Mientras tanto, el tutorial te guía paso a paso en tu negocio.
          </p>
          <Button
            className="mt-3"
            onClick={() => {
              setVideos(false);
              choose.mutate("tutorial");
            }}
          >
            Hacer el tutorial
          </Button>
        </Sheet>
      )}
    </section>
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
  const pct = Math.round((status.done / status.total) * 100);
  return (
    <section
      aria-label="Primeros pasos"
      className="flex flex-col gap-4 rounded-card border border-borde bg-superficie p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="m-0 flex-1 text-lg font-semibold">Primeros pasos</h2>
        <span className="text-sm text-texto-suave">
          {status.done} de {status.total}
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-neutro-suave"
        role="progressbar"
        aria-label="Avance"
        aria-valuemin={0}
        aria-valuemax={status.total}
        aria-valuenow={status.done}
      >
        <div
          className="h-full rounded-full bg-primario transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <ul className="m-0 list-none p-0">
        {status.steps.map((s) => (
          <li key={s.key} className="flex items-center gap-3 border-t border-borde py-3">
            {s.done ? (
              <CircleCheck size={22} className="shrink-0 text-exito" aria-label="Hecho" />
            ) : (
              <Circle size={22} className="shrink-0 text-texto-apagado" aria-label="Pendiente" />
            )}
            <span className="min-w-0 flex-1">
              <span className={s.done ? "text-texto-suave line-through" : "font-semibold"}>
                {s.title}
              </span>
              {s.detail && !s.done && (
                <span className="block text-[13px] text-texto-suave">{s.detail}</span>
              )}
            </span>
            {!s.done && (
              <Button variant="secondary" onClick={() => navigate(s.path)}>
                {s.action}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => navigate("/vender")}>Empezar a vender</Button>
        <Button variant="ghost" onClick={() => dismiss.mutate()}>
          Ocultar
        </Button>
      </div>
      <p className="m-0 text-xs text-texto-suave">
        Lo que no está cargado se da de alta al escanearlo en la venta.
      </p>
    </section>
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
