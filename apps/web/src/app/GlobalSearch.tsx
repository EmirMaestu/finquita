import { formatMoney } from "@mostrador/shared";
import { type LucideIcon, Package, Receipt, SearchX, User, Zap } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useNavigate } from "react-router";
import { searchCustomers } from "../data/customers";
import { useSettings } from "../data/settings";
import type { LocalCustomer, LocalProduct } from "../data/types";
import { productIndex } from "../sell/searchIndex";
import { useSyncStatus } from "../sync/status";
import { IconBubble } from "../ui/Avatar";
import { GroupLabel } from "../ui/Card";
import { SearchField } from "../ui/SearchField";
import { Sheet } from "../ui/Sheet";
import { EmptyState } from "../ui/States";
import { useCan } from "./session";

/** Búsqueda global (Ctrl+K o la lupa): productos, clientes, ventas por número y acciones. */
let open = false;
const listeners = new Set<() => void>();
export const globalSearch = {
  open() {
    open = true;
    for (const l of listeners) l();
  },
  close() {
    open = false;
    for (const l of listeners) l();
  },
};
function useOpen() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
    () => open,
  );
}

type Action = { label: string; path: string; perm?: Parameters<typeof useCan>[0] };
export const ACTIONS: Action[] = [
  { label: "Nueva venta", path: "/vender", perm: "sell" },
  { label: "Cerrar caja (arqueo y cierre)", path: "/caja/cierre", perm: "shift" },
  { label: "Abrir caja", path: "/caja", perm: "shift" },
  { label: "Historial de ventas", path: "/vender/historial", perm: "sell" },
  { label: "Historial de cierres", path: "/caja/historial", perm: "shift" },
  { label: "Cambiar precios", path: "/productos/precios", perm: "change_prices" },
  { label: "Modo carga", path: "/productos/carga" },
  { label: "Importar productos (Excel o CSV)", path: "/productos/importar", perm: "change_prices" },
  { label: "Recibir mercadería", path: "/compras/recepcion", perm: "count_receive" },
  { label: "Pedido sugerido", path: "/compras/sugerido", perm: "build_orders" },
  { label: "Proveedores", path: "/compras/proveedores", perm: "build_orders" },
  { label: "Clientes y fiado", path: "/clientes", perm: "sell" },
  { label: "Reportes", path: "/reportes", perm: "reports" },
  { label: "Conteos de inventario", path: "/productos/conteos", perm: "count_receive" },
  { label: "Avisos", path: "/avisos" },
  { label: "Ajustes", path: "/ajustes", perm: "settings" },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Acciones que coinciden con lo tipeado ("cerrar caja", "precios"). */
export function matchActions(term: string, list = ACTIONS): Action[] {
  const q = norm(term.trim());
  if (!q) return [];
  return list.filter((a) => norm(a.label).includes(q));
}

export function GlobalSearch() {
  const isOpen = useOpen();
  const navigate = useNavigate();
  const list = useRef<HTMLElement>(null);
  const [term, setTerm] = useState("");
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const { version } = useSyncStatus();
  const can = {
    sell: useCan("sell"),
    shift: useCan("shift"),
    change_prices: useCan("change_prices"),
    count_receive: useCan("count_receive"),
    build_orders: useCan("build_orders"),
    reports: useCan("reports"),
    settings: useCan("settings"),
  } as Record<string, boolean>;

  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        globalSearch.open();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (!isOpen) setTerm("");
  }, [isOpen]);

  useEffect(() => {
    let cancelled = false;
    const q = term.trim();
    if (!q) {
      setProducts([]);
      setCustomers([]);
      return;
    }
    void Promise.all([productIndex(version), searchCustomers(q, 5)]).then(([idx, cs]) => {
      if (cancelled) return;
      setProducts(idx.search(q, 6));
      setCustomers(cs);
    });
    return () => {
      cancelled = true;
    };
  }, [term, version]);

  const { features } = useSettings();
  const actions = useMemo(
    () =>
      matchActions(term)
        .filter((a) => !a.perm || can[a.perm])
        .map((a) =>
          a.path === "/productos/conteos" && !features.counts
            ? can.settings
              ? {
                  ...a,
                  label: "Conteos de inventario (apagados: prendelos en Funciones)",
                  path: "/ajustes/funciones",
                }
              : { ...a, label: "Conteos de inventario (apagados: los prende el dueño en Ajustes)" }
            : a,
        ),
    [term, can, features.counts],
  );
  const saleNumber = /^\d{1,6}$/.test(term.trim()) ? Number(term.trim()) : null;
  const go = (path: string) => {
    globalSearch.close();
    navigate(path);
  };
  if (!isOpen) return null;
  /** Flechas para recorrer los resultados; Enter abre el que tiene el foco (o el primero). */
  const moveFocus = (e: KeyboardEvent<HTMLElement>) => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>("[data-result]") ?? [])];
    if (!all.length) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      all[Math.min(at + 1, all.length - 1)]?.focus();
    } else if (e.key === "ArrowUp" && at >= 0) {
      e.preventDefault();
      if (at === 0) list.current?.querySelector("input")?.focus();
      else all[at - 1]?.focus();
    } else if (e.key === "Enter" && at < 0 && term.trim()) {
      e.preventDefault();
      all[0]?.click();
    }
  };
  return (
    <Sheet open onClose={() => globalSearch.close()} title="Buscar">
      <search className="flex flex-col gap-4 pb-3" ref={list} onKeyDown={moveFocus}>
        <SearchField
          label="Buscar en todo"
          placeholder="Producto, cliente, venta o acción"
          value={term}
          onChange={setTerm}
          autoFocus
        />
        {!term.trim() && (
          <p className="pui-text pui-subtle px-1">
            Probá «yerba», «rosa», «cerrar caja» o «cambiar precios».
          </p>
        )}
        {actions.length > 0 && (
          <Results title="Acciones">
            {actions.map((a) => (
              <Result key={a.path} icon={Zap} onClick={() => go(a.path)} title={a.label} />
            ))}
          </Results>
        )}
        {products.length > 0 && (
          <Results title="Productos">
            {products.map((p) => (
              <Result
                key={p.id}
                icon={Package}
                onClick={() => go(`/productos/${p.id}`)}
                title={p.name}
                end={formatMoney(p.priceCents)}
              />
            ))}
          </Results>
        )}
        {customers.length > 0 && can.sell && (
          <Results title="Clientes">
            {customers.map((c) => (
              <Result
                key={c.id}
                icon={User}
                onClick={() => go(`/clientes/${c.id}`)}
                title={c.name}
                end={c.balanceCents ? `debe ${formatMoney(c.balanceCents)}` : "al día"}
              />
            ))}
          </Results>
        )}
        {saleNumber !== null && can.sell && (
          <Results title="Ventas">
            <Result
              icon={Receipt}
              onClick={() => go(`/vender/historial?numero=${saleNumber}`)}
              title={`Venta ${String(saleNumber).padStart(6, "0")} en el historial`}
            />
          </Results>
        )}
        {term.trim() &&
          !actions.length &&
          !products.length &&
          !customers.length &&
          saleNumber === null && (
            <EmptyState
              small
              icon={<SearchX />}
              title={`No hay nada con «${term.trim()}»`}
              body="Probá con menos letras o con otra palabra."
            />
          )}
      </search>
    </Sheet>
  );
}

function Results({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <GroupLabel as="h3" className="px-3 pb-1">
        {title}
      </GroupLabel>
      <div className="pui-list">{children}</div>
    </section>
  );
}

function Result({
  icon,
  title,
  end,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  end?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" data-result onClick={onClick} className="pui-row pui-row--dense">
      <IconBubble icon={icon} tone="neutro" size="sm" />
      <span className="pui-row__body truncate">{title}</span>
      {end && <span className="pui-row__trail tnum text-texto-suave">{end}</span>}
    </button>
  );
}
