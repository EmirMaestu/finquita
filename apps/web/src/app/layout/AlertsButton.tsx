import { Bell } from "lucide-react";
import { useNavigate } from "react-router";
import { useShell } from "../shell";

/** Campana de Avisos, con la cantidad sin leer. */
export function AlertsButton() {
  const { unreadAlerts: n } = useShell();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      aria-label={`Avisos${n ? `: ${n} sin leer` : ""}`}
      title="Avisos"
      onClick={() => navigate("/avisos")}
      className="pui-iconbtn"
    >
      <Bell aria-hidden />
      {n > 0 && (
        <span aria-hidden className="pui-dot">
          {n > 99 ? "99" : n}
        </span>
      )}
    </button>
  );
}
