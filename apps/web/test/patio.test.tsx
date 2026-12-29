import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearPatioReturn, patioReturn } from "../src/app/patio";
import { credentials } from "../src/data/api";
import { LoginPage } from "../src/pages/auth/LoginPage";
import { renderRoutes } from "./render";

const renderApp = (element: ReactElement) => renderRoutes([{ path: "/", element }]);
const link = () => screen.getByRole("link", { name: "Entrar con Patio" });

describe("entrar con Patio", () => {
  afterEach(() => {
    credentials.setDevice(null);
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("solo aparece si está prendido, y vuelve a la pantalla donde estaba", () => {
    history.replaceState(null, "", "/vender?patio=error");
    const { unmount } = renderApp(<LoginPage />);
    expect(screen.queryByRole("link", { name: "Entrar con Patio" })).toBeNull();
    unmount();
    renderApp(<LoginPage patio />);
    expect(link()).toHaveAttribute("href", "/api/patio/login?volver=%2Fvender");
  });

  it("en un dispositivo habilitado pide la clave aunque haya otra cuenta abierta", () => {
    credentials.setDevice("token");
    renderApp(<LoginPage patio />);
    expect(link()).toHaveAttribute("href", "/api/patio/login?volver=%2F&otra=1");
  });

  it("sin conexión no sale de la app: avisa", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderApp(<LoginPage patio />);
    await userEvent.click(link());
    expect(screen.getByRole("alert")).toHaveTextContent("hace falta internet");
  });

  it("traduce con qué volvió y no muestra textos que vengan en la dirección", () => {
    history.replaceState(null, "", "/?patio=vencido&x=1");
    expect(patioReturn()).toEqual({
      link: false,
      error: "El ingreso con Patio venció. Probá de nuevo.",
    });
    clearPatioReturn();
    expect(location.search).toBe("?x=1");
    for (const raro of ["<b>hola</b>", "constructor", ""]) {
      history.replaceState(null, "", `/?patio=${encodeURIComponent(raro)}`);
      expect(patioReturn()).toEqual({ link: false, error: null });
    }
  });
});
