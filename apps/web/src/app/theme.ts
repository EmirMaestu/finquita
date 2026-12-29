export type Theme = "claro" | "oscuro" | "sistema";

/** Tema claro por defecto; el oscuro se elige en el menú del usuario o sigue al sistema. */
export function applyTheme(theme: Theme) {
  const dark =
    theme === "oscuro" ||
    (theme === "sistema" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // La barra del sistema (iPhone, PWA) acompaña al fondo de la app.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#11140f" : "#ffffff");
}

const KEY = "mostrador.theme";

/** Cambia el aspecto en este dispositivo (cada uno elige el suyo). */
export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {}
  applyTheme(theme);
}

/** Con "automático", acompaña al sistema cuando cambia de claro a oscuro. */
export function followSystemTheme() {
  window
    .matchMedia?.("(prefers-color-scheme: dark)")
    .addEventListener?.("change", () => savedTheme() === "sistema" && applyTheme("sistema"));
}

export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "oscuro" || t === "sistema") return t;
  } catch {}
  return "claro";
}
