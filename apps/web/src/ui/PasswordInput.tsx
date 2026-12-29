import { Eye, EyeOff } from "lucide-react";
import { forwardRef, type InputHTMLAttributes, type ReactNode, useId, useState } from "react";
import { cx } from "./cx";

/** Contraseña con el ojo para ver lo escrito (en el celular se tipea a ciegas y se erra). */
export const PasswordInput = forwardRef<
  HTMLInputElement,
  { label: string; hint?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "type">
>(function PasswordInput({ label, hint, className, ...rest }, ref) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className={cx("pui-field", className)}>
      <label htmlFor={id} className="pui-field__label">
        {label}
      </label>
      <div className="pui-group">
        <input
          id={id}
          ref={ref}
          type={shown ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="pui-input"
          {...rest}
        />
        <button
          type="button"
          className="pui-iconbtn"
          aria-label={shown ? "Ocultar lo escrito" : "Mostrar lo escrito"}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          <Icon aria-hidden />
        </button>
      </div>
      {hint && <span className="pui-field__hint">{hint}</span>}
    </div>
  );
});
