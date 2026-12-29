/** Asistente por pasos: los hechos y el actual, marcados arriba con una línea. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="pui-steps" aria-label="Pasos">
      {steps.map((s, i) => (
        <li
          key={s}
          aria-current={i === current ? "step" : undefined}
          data-done={i < current || undefined}
        >
          {s}
        </li>
      ))}
    </ol>
  );
}
