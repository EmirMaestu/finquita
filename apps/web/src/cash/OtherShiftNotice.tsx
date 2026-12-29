import { formatTime } from "@mostrador/shared";
import { useNavigate } from "react-router";
import { useMe } from "../app/session";
import { Notice, NoticeAction } from "../ui/Notice";
import { useRegister } from "./useRegister";

/** La caja la abrió otra persona: se avisa y se ofrece cerrar ese turno antes de seguir. */
export function OtherShiftNotice({ className }: { className?: string }) {
  const me = useMe();
  const reg = useRegister();
  const navigate = useNavigate();
  const shift = reg.shift;
  if (!me || !shift || shift.memberId === me.member.id || !reg.cashierName) return null;
  return (
    <Notice
      tone="info"
      role="status"
      className={className}
      action={
        <NoticeAction onClick={() => navigate("/caja/cierre")}>
          Cerrar el turno de {reg.cashierName}
        </NoticeAction>
      }
    >
      La caja la abrió {reg.cashierName} a las {formatTime(new Date(shift.openedAt))}: lo que vendas
      entra en su turno.
    </Notice>
  );
}
