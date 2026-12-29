// apps/api/src/admin/views.ts
import { formatDate, formatTime } from "@mostrador/shared";
import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import type { Role } from "../db/schema/index";
import type { Backup, SystemStatus } from "./status";
import type { AdminUser } from "./users";

export type Flash = { kind: "ok" | "error"; text: string; secret?: string };

const ROLE_LABEL: Record<Role, string> = {
  owner: "Dueño",
  manager: "Encargado",
  cashier: "Cajero",
  stocker: "Repositor",
};

const when = (d: Date | null) => (d ? `${formatDate(d)} ${formatTime(d)}` : "—");

export function bytes(n: number | null): string {
  if (n === null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ${units[i]}`;
}

const CSS = `
:root{color-scheme:light;--fondo:#fff;--superficie:#fff;--borde:#dfe1de;--borde-f:#868685;--texto:#0e0f0c;--suave:#454745;
--bruma:#e8ebe6;--accion:#9fe870;--accion-2:#8cdd5a;--sobre-accion:#163300;--tinta:#163300;--niebla:#e2f6d5;--sobre-niebla:#163300;
--exito:#054d28;--exito-s:#e2f6d5;--peligro:#a01c24;--peligro-s:#fbe7e8}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--fondo:#11140f;--superficie:#1c2019;--borde:#343a2f;--borde-f:#737a6e;
--texto:#f3f6f0;--suave:#c8cec3;--bruma:#262b22;--accion-2:#b5f190;--tinta:#9fe870;--niebla:#2a3b1c;--sobre-niebla:#d6f8bf;
--exito:#9fe870;--exito-s:#1d3a1a;--peligro:#ffb3b5;--peligro-s:#431b1d}}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);
font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:1000px;margin:0 auto;padding:24px 16px 56px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px}
h1{font-size:30px;line-height:36px;letter-spacing:-.03em;font-weight:600;margin:8px 0}
h2{font-size:20px;line-height:28px;letter-spacing:-.015em;font-weight:600;margin:32px 0 12px}
section{background:var(--superficie);border:1px solid var(--borde);border-radius:16px;padding:8px 20px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px 20px 12px 0;
border-bottom:1px solid var(--borde);vertical-align:middle}tr:last-child>*{border-bottom:0}
th{color:var(--suave);font-weight:500;font-size:14px}
.scroll{overflow-x:auto}.ok{color:var(--exito)}.mal{color:var(--peligro);font-weight:600}.suave{color:var(--suave)}
.flash{padding:16px;border-radius:16px;margin:16px 0}.flash.ok{background:var(--exito-s)}
.flash.error{background:var(--peligro-s);color:var(--peligro)}code{font-size:18px;font-weight:600;letter-spacing:1px}
form{display:inline-flex;gap:8px;margin:4px 0}input{font:inherit;min-height:44px;padding:8px 14px;
border:1px solid var(--borde-f);border-radius:10px;background:var(--superficie);color:var(--texto)}
input[name=pin]{width:120px}button{font:inherit;font-weight:600;min-height:44px;padding:8px 18px;border-radius:999px;
border:0;background:var(--accion);color:var(--sobre-accion);cursor:pointer;white-space:nowrap}
button:hover{background:var(--accion-2)}
button.sec{background:var(--niebla);color:var(--sobre-niebla)}button.sec:hover{filter:brightness(.95)}
a{color:var(--tinta);font-weight:600;text-underline-offset:3px}
:focus-visible{outline:2px solid var(--tinta);outline-offset:2px}
.login{max-width:360px;margin:15vh auto}.login form{display:flex;flex-direction:column;gap:12px;width:100%}
`;

function layout(title: string, body: HtmlEscapedString | Promise<HtmlEscapedString>) {
  return html`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${title}</title>
    <style>${raw(CSS)}</style>
  </head>
  <body>
    <main>${body}</main>
  </body>
</html>`;
}

export function loginPage(error?: string) {
  return layout(
    "Panel de soporte",
    html`<div class="login">
      <h1>Panel de soporte</h1>
      ${error ? html`<p class="flash error">${error}</p>` : ""}
      <form method="post" action="/api/admin/login">
        <input type="password" name="password" placeholder="Contraseña" aria-label="Contraseña"
          autocomplete="current-password" autofocus required />
        <button type="submit">Entrar</button>
      </form>
    </div>`,
  );
}

export function errorPage(requestId: string) {
  return layout(
    "Algo falló",
    html`<h1>Algo falló</h1>
      <p>Buscá este código en los logs de la API: <code>${requestId}</code></p>
      <p><a href="/api/admin">Volver al panel</a></p>`,
  );
}

function statusRows(s: SystemStatus | null) {
  if (!s) return html`<p class="mal">No disponible</p>`;
  const row = (label: string, value: unknown, ok?: boolean) =>
    html`<tr>
      <th>${label}</th>
      <td class="${ok === undefined ? "" : ok ? "ok" : "mal"}">${value}</td>
    </tr>`;
  return html`<table>
    ${row("Versión", `${s.version} · prendida desde ${when(s.startedAt)}`)}
    ${row(
      "Base",
      s.db.ok ? `Responde en ${s.db.ms} ms · ${bytes(s.db.sizeBytes)}` : "No responde",
      s.db.ok,
    )}
    ${row(
      "Worker",
      s.worker.lastRun ? `Última corrida: ${when(s.worker.lastRun)}` : "Sin corridas registradas",
      !s.worker.stale,
    )}
    ${row(
      "Disco",
      s.disk ? `${bytes(s.disk.freeBytes)} libres de ${bytes(s.disk.totalBytes)}` : "No disponible",
    )}
    ${row(
      "Última copia",
      s.lastBackup
        ? `${when(s.lastBackup.modifiedAt)} · ${bytes(s.lastBackup.size)}`
        : "Todavía no hay copias",
      !s.backupStale,
    )}
  </table>`;
}

function usersTable(users: AdminUser[] | null) {
  if (!users) return html`<p class="mal">No disponible</p>`;
  return html`<div class="scroll">
    <table>
      <tr>
        <th>Nombre</th>
        <th>Rol</th>
        <th>Email</th>
        <th>Último ingreso</th>
        <th>Acciones</th>
      </tr>
      ${users.map(
        (u) => html`<tr>
          <td>${u.name}${u.active ? "" : html` <span class="suave">(inactivo)</span>`}</td>
          <td>${ROLE_LABEL[u.role]}</td>
          <td>${u.email ?? "—"}</td>
          <td>${when(u.lastLogin)}</td>
          <td>
            ${
              u.hasAccount
                ? html`<form method="post" action="/api/admin/users/${encodeURIComponent(u.id)}/password">
                    <button class="sec" type="submit">Resetear contraseña</button>
                  </form>`
                : ""
            }
            ${
              u.hasPin
                ? html`<form method="post" action="/api/admin/users/${encodeURIComponent(u.id)}/pin">
                    <input name="pin" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6"
                      autocomplete="off" aria-label="PIN nuevo de ${u.name}"
                      placeholder="PIN nuevo" required />
                    <button class="sec" type="submit">Resetear PIN</button>
                  </form>`
                : ""
            }
          </td>
        </tr>`,
      )}
    </table>
  </div>`;
}

function backupsTable(backups: Backup[]) {
  if (!backups.length) return html`<p class="suave">Todavía no hay copias.</p>`;
  return html`<table>
    ${backups.map(
      (b) => html`<tr>
        <td>${when(b.modifiedAt)}</td>
        <td>${bytes(b.size)}</td>
        <td><a href="/api/admin/backups/${encodeURIComponent(b.name)}">Descargar</a></td>
      </tr>`,
    )}
  </table>`;
}

export function panelPage(p: {
  status: SystemStatus | null;
  users: AdminUser[] | null;
  backups: Backup[];
  flash?: Flash;
}) {
  return layout(
    "Panel de soporte",
    html`<header>
        <h1>Panel de soporte</h1>
        <form method="post" action="/api/admin/logout">
          <button class="sec" type="submit">Salir</button>
        </form>
      </header>
      ${
        p.flash
          ? html`<div class="flash ${p.flash.kind}">
              ${p.flash.text}
              ${p.flash.secret ? html`<br /><code>${p.flash.secret}</code>` : ""}
            </div>`
          : ""
      }
      <h2>Estado del sistema</h2>
      <section>${statusRows(p.status)}</section>
      <h2>Usuarios</h2>
      <section>${usersTable(p.users)}</section>
      <h2>Copias</h2>
      <section>${backupsTable(p.backups)}</section>`,
  );
}
