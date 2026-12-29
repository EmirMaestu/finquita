import { useState } from "react";
import { savedTheme, saveTheme, type Theme } from "../app/theme";
import { Segmented } from "./Segmented";

const OPTIONS: { id: Theme; label: string }[] = [
  { id: "claro", label: "Claro" },
  { id: "oscuro", label: "Oscuro" },
  { id: "sistema", label: "Automático" },
];

/** Aspecto claro, oscuro o el que tenga el sistema. Se guarda en este dispositivo. */
export function ThemePicker({ fill }: { fill?: boolean }) {
  const [theme, setTheme] = useState(savedTheme);
  return (
    <Segmented
      label="Aspecto"
      options={OPTIONS}
      value={theme}
      fill={fill}
      onChange={(t) => {
        setTheme(t);
        saveTheme(t);
      }}
    />
  );
}
