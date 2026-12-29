import { Search, X } from "lucide-react";
import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { IconButton } from "./Button";
import { cx } from "./cx";

/** Buscador en píldora, con la lupa adentro y una cruz para vaciarlo. */
export const SearchField = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
    /** Nombre del campo (también el texto de ayuda, si no hay `placeholder`). */
    label: string;
    value: string;
    onChange: (v: string) => void;
    trailing?: ReactNode;
  }
>(function SearchField({ label, value, onChange, trailing, className, placeholder, ...rest }, ref) {
  return (
    <div className={cx("pui-search", className)}>
      <Search aria-hidden />
      <input
        ref={ref}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? label}
        autoComplete="off"
        enterKeyHint="search"
        className="pui-input"
        {...rest}
      />
      {(value || trailing) && (
        <span className="pui-search__end">
          {value && (
            <IconButton label="Vaciar la búsqueda" size="sm" onClick={() => onChange("")}>
              <X aria-hidden />
            </IconButton>
          )}
          {trailing}
        </span>
      )}
    </div>
  );
});
