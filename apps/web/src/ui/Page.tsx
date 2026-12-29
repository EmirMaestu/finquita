import { ArrowLeft } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { useNavigate } from "react-router";
import { IconButton } from "./Button";
import { cx } from "./cx";
import { useWide } from "./useMedia";

const WIDTH = {
  /** Formularios y comprobantes. */
  form: "max-w-[34rem]",
  /** Listas para leer de arriba abajo. */
  list: "max-w-[45rem]",
  /** Lo normal: hasta 1200 px. */
  full: "max-w-[75rem]",
  /** Tablas con muchas columnas. */
  wide: "max-w-[95rem]",
} as const;

/** El marco de cada pantalla: márgenes, ancho y aire entre bloques. */
export function Page({
  width = "full",
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { width?: keyof typeof WIDTH }) {
  return (
    <div
      className={cx(
        "mx-auto flex w-full flex-col gap-5 px-4 pt-3 pb-8 sm:px-6 lg:gap-7 lg:px-10 lg:pt-8 lg:pb-14",
        WIDTH[width],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/** Título de la pantalla, con volver a la izquierda y las acciones a la derecha. */
export function PageHeader({
  title,
  detail,
  back,
  actions,
  root,
}: {
  title: ReactNode;
  detail?: ReactNode;
  /** A dónde vuelve (una ruta) o qué hace, con su nombre ("Volver a Productos"). */
  back?: { label: string; to?: string; onClick?: () => void };
  actions?: ReactNode;
  /** Pantalla principal de un módulo: en el celular el título ya está en la barra de arriba. */
  root?: boolean;
}) {
  const navigate = useNavigate();
  // En el celular la barra de arriba ya lleva el título principal (el módulo).
  const Title = useWide() ? "h1" : "h2";
  return (
    <header
      data-print-hide
      className={cx("pui-pagehead mb-0", root && !actions && !detail && "hidden lg:flex")}
    >
      <div
        className={cx(
          "pui-pagehead__body flex items-center gap-3",
          root && !detail && "hidden lg:flex",
        )}
      >
        {back && (
          <IconButton
            label={back.label}
            tone="soft"
            onClick={() => (back.to ? navigate(back.to) : back.onClick?.())}
          >
            <ArrowLeft aria-hidden />
          </IconButton>
        )}
        <div className="min-w-0">
          <Title className={cx("pui-title pui-title--screen", root && "hidden lg:block")}>
            {title}
          </Title>
          {detail && <div className="pui-pagehead__sub mt-0.5 lg:mt-1">{detail}</div>}
        </div>
      </div>
      {actions && <div className="pui-pagehead__actions">{actions}</div>}
    </header>
  );
}
