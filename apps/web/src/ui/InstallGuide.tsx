import { Share, SquarePlus, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "./Button";
import { cx } from "./cx";

type Env = { userAgent: string; standalone: boolean; maxTouchPoints: number };

/** En iPhone no hay botón de instalar: hay que agregarla a inicio desde Safari. */
export function shouldShowInstallGuide(env: Env): boolean {
  if (env.standalone) return false;
  const ua = env.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return iOS && safari;
}

export function currentEnv(): Env {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    standalone: nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
  };
}

const KEY = "mostrador.installGuide";

export function InstallGuide({ env = currentEnv() }: { env?: Env }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "hidden";
    } catch {
      return false;
    }
  });
  const [open, setOpen] = useState(false);
  if (hidden || !shouldShowInstallGuide(env)) return null;
  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, "hidden");
    } catch {}
  };
  return (
    <section
      aria-label="Instalá Mostrador en tu iPhone"
      className="pui-card pui-card--mist mx-4 mt-3 flex flex-col gap-2 py-2 pr-2 pl-4"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-h-11 flex-1 items-center justify-between gap-2 border-0 bg-transparent p-0 text-left"
        >
          <span className="font-semibold">Instalá Mostrador en tu iPhone</span>
          <span className="pui-link text-sm text-current">{open ? "Ocultar" : "Ver cómo"}</span>
        </button>
        <IconButton label="Cerrar" onClick={close}>
          <X aria-hidden />
        </IconButton>
      </div>
      <ol className={cx("m-0 flex list-none flex-col gap-3 p-0 pb-3", !open && "hidden")}>
        <li className="flex items-center gap-3">
          <span className="pui-avatar pui-avatar--sm bg-marca text-sobre-marca">1</span>
          Tocá Compartir <Share size={20} aria-label="Compartir" />
        </li>
        <li className="flex items-center gap-3">
          <span className="pui-avatar pui-avatar--sm bg-marca text-sobre-marca">2</span>
          Elegí Agregar a inicio <SquarePlus size={20} aria-hidden />
        </li>
      </ol>
    </section>
  );
}
