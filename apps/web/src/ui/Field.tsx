import { CircleAlert } from "lucide-react";
import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useId,
} from "react";
import { cx } from "./cx";

type FieldProps = {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
};

function Help({ hint, error }: { hint?: ReactNode; error?: string | null }) {
  if (error)
    return (
      <span className="pui-field__error">
        <CircleAlert aria-hidden />
        {error}
      </span>
    );
  return hint ? <span className="pui-field__hint font-normal">{hint}</span> : null;
}

export const TextField = forwardRef<
  HTMLInputElement,
  FieldProps & InputHTMLAttributes<HTMLInputElement>
>(function TextField({ label, hint, error, className, ...rest }, ref) {
  const id = useId();
  return (
    <label htmlFor={id} className={cx("pui-field", className)}>
      <span className="pui-field__label">{label}</span>
      <input
        id={id}
        ref={ref}
        aria-invalid={Boolean(error)}
        className={cx(
          "pui-input",
          (rest.inputMode === "decimal" || rest.inputMode === "numeric") && "pui-input--num",
        )}
        {...rest}
      />
      <Help hint={hint} error={error} />
    </label>
  );
});

/** Campo corto para una cantidad o un precio dentro de una fila o una tabla. */
export const CellInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function CellInput({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={cx(
          "pui-input pui-input--sm pui-input--num shrink-0 px-3 text-right font-semibold",
          className ?? "w-24",
        )}
        {...rest}
      />
    );
  },
);

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...rest
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <label htmlFor={id} className={cx("pui-field", className)}>
      <span className="pui-field__label">{label}</span>
      <select
        id={id}
        aria-invalid={Boolean(error)}
        className="pui-input pui-select truncate"
        {...rest}
      >
        {children}
      </select>
      <Help hint={hint} error={error} />
    </label>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="pui-choice pui-choice--end min-h-12">
      <span className="pui-choice__body">
        <span className="font-semibold">{label}</span>
        {hint && <span className="pui-choice__hint">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="pui-switch"
      />
    </label>
  );
}
