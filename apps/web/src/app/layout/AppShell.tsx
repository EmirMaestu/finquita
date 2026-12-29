import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { PinAuthorizer } from "../../auth/pinAuth";
import { GlobalScan } from "../../scan/GlobalScan";
import { Confirmer } from "../../ui/confirm";
import { InstallGuide } from "../../ui/InstallGuide";
import { Toaster } from "../../ui/toast";
import { GlobalSearch } from "../GlobalSearch";
import { moduleForPath } from "../modules";
import { useViewport } from "../useViewport";
import { BottomBar } from "./BottomBar";
import { CounterTopBar } from "./CounterTopBar";
import { DesktopTopBar } from "./DesktopTopBar";
import { MobileTopBar } from "./MobileTopBar";
import { Rail } from "./Rail";
import { SessionExpiredBar } from "./SessionExpiredBar";
import { Sidebar } from "./Sidebar";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem("mostrador.sidebar") === "collapsed";
  } catch {
    return false;
  }
}

/**
 * Celular: barra superior y barra inferior. Tablet vertical: barra angosta.
 * Compu: barra lateral de alto completo (se puede achicar) y arriba la búsqueda, la caja y los avisos.
 */
export function AppShell() {
  const { layout } = useViewport();
  const location = useLocation();
  const title =
    location.pathname === "/mas"
      ? "Más"
      : location.pathname.startsWith("/avisos")
        ? "Avisos"
        : (moduleForPath(location.pathname)?.label ?? "");
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // Cada pantalla arranca arriba (si no, Caja abría scrolleada hasta el fondo de Ajustes).
  const path = location.pathname;
  useEffect(() => {
    if (!path) return;
    window.scrollTo(0, 0);
    for (const m of document.querySelectorAll("main")) m.scrollTo?.(0, 0);
  }, [path]);

  /** Lo que vive por encima de todas las pantallas. */
  const overlays = (
    <>
      <GlobalScan />
      <GlobalSearch />
      <Toaster />
      <PinAuthorizer />
      <Confirmer />
    </>
  );

  if (layout === "phone") {
    return (
      <div className="flex min-h-full flex-col bg-fondo" data-layout="phone">
        <MobileTopBar title={title} />
        <SessionExpiredBar />
        <main className="flex-1 pb-[calc(var(--pui-tab-h)+env(safe-area-inset-bottom)+16px)]">
          {location.pathname === "/inicio" && <InstallGuide />}
          <Outlet />
        </main>
        <BottomBar />
        {overlays}
      </div>
    );
  }

  if (layout === "tablet") {
    return (
      <div className="flex h-full bg-fondo" data-layout="tablet">
        <Rail />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileTopBar title={title} />
          <SessionExpiredBar />
          <main className="min-h-0 flex-1 overflow-y-auto">
            <Outlet />
          </main>
        </div>
        {overlays}
      </div>
    );
  }

  // Modo mostrador: Vender ocupa toda la pantalla, sin barra lateral.
  if (location.pathname === "/vender") {
    return (
      <div className="flex h-full flex-col bg-fondo" data-layout={layout} data-mode="counter">
        <CounterTopBar />
        <SessionExpiredBar />
        <main className="min-h-0 flex-1">
          <Outlet />
        </main>
        {overlays}
      </div>
    );
  }

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("mostrador.sidebar", c ? "open" : "collapsed");
      } catch {}
      return !c;
    });
  };

  return (
    <div className="pui-app h-full min-h-0 grid-cols-[auto_minmax(0,1fr)]" data-layout={layout}>
      {collapsed ? <Rail onToggle={toggle} /> : <Sidebar onToggle={toggle} />}
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <DesktopTopBar />
        {/* En la compu también: es la que pide el PIN cuando la sesión vence (ronda 3). */}
        <SessionExpiredBar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      {overlays}
    </div>
  );
}
