import { LogOut, SunMoon, Users } from "lucide-react";
import { lockScreen } from "../app/lock";
import { BOTTOM_BAR, MODULES } from "../app/modules";
import { usePinEnabled, useSignOut } from "../app/session";
import { isVisible, useShell } from "../app/shell";
import { credentials } from "../data/api";
import { Avatar, IconBubble } from "../ui/Avatar";
import { GroupLabel } from "../ui/Card";
import { List, Row } from "../ui/List";
import { Page, PageHeader } from "../ui/Page";
import { ThemePicker } from "../ui/ThemePicker";

/** "Más" del celular: los módulos que no entran en la barra inferior, la cuenta y el aspecto. */
export function MorePage() {
  const shell = useShell();
  const items = MODULES.filter((m) => !BOTTOM_BAR.includes(m.id) && isVisible(shell, m.id));
  const signOut = useSignOut();
  const pinOn = usePinEnabled();
  // Con el PIN apagado se cambia de usuario con contraseña en cualquier dispositivo.
  const hasDevice = Boolean(credentials.get().deviceToken) || !pinOn;
  return (
    <Page width="list">
      <PageHeader root title="Más" />
      <List className="-mx-3">
        {items.map((m) => (
          <Row
            key={m.id}
            to={m.path}
            leading={<IconBubble icon={m.icon} />}
            title={m.label}
            chevron
          />
        ))}
      </List>
      <div>
        <GroupLabel as="h2" className="mb-1">
          Tu cuenta
        </GroupLabel>
        {shell.user && (
          <div className="pui-row -mx-3">
            <span className="pui-row__lead">
              <Avatar name={shell.user.name} />
            </span>
            <span className="pui-row__body">
              <span className="pui-row__title">{shell.user.name}</span>
              <span className="pui-row__sub">{shell.businessName}</span>
            </span>
          </div>
        )}
        <div className="flex flex-col gap-3 py-3">
          <span className="flex items-center gap-3.5">
            <IconBubble icon={SunMoon} tone="neutro" />
            <span className="font-semibold">Aspecto</span>
          </span>
          <ThemePicker fill />
        </div>
        <List className="-mx-3">
          {hasDevice && (
            <Row
              onClick={() => lockScreen.open()}
              leading={<IconBubble icon={Users} tone="neutro" />}
              title="Cambiar de usuario"
              chevron
            />
          )}
          <Row
            onClick={() => void signOut()}
            leading={<IconBubble icon={LogOut} tone="peligro" />}
            title={<span className="text-peligro">Salir</span>}
          />
        </List>
      </div>
    </Page>
  );
}
