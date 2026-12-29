import { cx } from "./cx";

/** Ícono de la app (patio-ui/iconos/finquita.svg): un toldo de almacén, en su baldosa. */
export function BrandMark({
  size = "md",
  tone,
}: {
  size?: "sm" | "md" | "lg" | "xl";
  /** Sobre el panel oscuro, la baldosa va en lima. */
  tone?: "lime";
}) {
  return (
    <span
      aria-hidden
      className={cx("pui-appmark", size !== "md" && MARK[size], tone && "pui-appmark--lime")}
    >
      <svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true">
        <path d="M13 11L35 11C36.66 11 38 12.34 38 14L38 20.4C38 22.33 36.43 23.9 34.5 23.9C32.57 23.9 31 22.33 31 20.4C31 22.33 29.43 23.9 27.5 23.9C25.57 23.9 24 22.33 24 20.4C24 22.33 22.43 23.9 20.5 23.9C18.57 23.9 17 22.33 17 20.4C17 22.33 15.43 23.9 13.5 23.9C11.57 23.9 10 22.33 10 20.4L10 14C10 12.34 11.34 11 13 11ZM35.6 34.4C35.6 35.84 34.44 37 33 37L31.2 37L31.2 30C31.2 29.23 30.57 28.6 29.8 28.6L26.6 28.6C25.83 28.6 25.2 29.23 25.2 30L25.2 37L15 37C13.56 37 12.4 35.84 12.4 34.4L12.4 26.2L35.6 26.2ZM17.3 28.6C16.58 28.6 16 29.18 16 29.9L16 31.9C16 32.62 16.58 33.2 17.3 33.2L20.5 33.2C21.22 33.2 21.8 32.62 21.8 31.9L21.8 29.9C21.8 29.18 21.22 28.6 20.5 28.6Z" />
      </svg>
    </span>
  );
}

const MARK = { sm: "pui-appmark--sm", lg: "pui-appmark--lg", xl: "pui-appmark--xl" } as const;
