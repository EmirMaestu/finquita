import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { PwaUpdater } from "./app/PwaUpdater";
import { routes } from "./app/routes";
import { SessionGate } from "./app/SessionGate";
import { applyTheme, followSystemTheme, savedTheme } from "./app/theme";
import { CatalogPage } from "./pages/catalog/CatalogPage";
import { syncEngine } from "./sync";
import { listenServerEvents } from "./sync/events";
import "./patio-ui/css/fonts.css";
import "./styles.css";

applyTheme(savedTheme());
followSystemTheme();

const queryClient = new QueryClient({
  // Sin internet no se pausa nada: la app es local primero (la cola se encarga de mandar).
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, networkMode: "always" },
    mutations: { networkMode: "always" },
  },
});
const root = document.getElementById("root");
if (!root) throw new Error("Falta #root");

// Catálogo online (/c/<negocio>): página pública, sin sesión ni copia local.
const publicCatalog = location.pathname.match(/^\/c\/([^/]+)\/?$/);

if (publicCatalog?.[1]) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <CatalogPage slug={decodeURIComponent(publicCatalog[1])} />
      </QueryClientProvider>
    </StrictMode>,
  );
} else {
  // Que el navegador no borre la copia local (catálogo y ventas sin sincronizar).
  void navigator.storage?.persist?.().catch(() => {});

  syncEngine().start();
  // El servidor avisa por SSE cuando hay cambios para bajar.
  listenServerEvents(() => void syncEngine().kick());

  const router = createBrowserRouter(routes);
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <SessionGate>
          <RouterProvider router={router} />
          <PwaUpdater />
        </SessionGate>
      </QueryClientProvider>
    </StrictMode>,
  );
}
