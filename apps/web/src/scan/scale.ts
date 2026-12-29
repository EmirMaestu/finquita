import { readStableWeight, type SerialLike } from "@mostrador/shared";

/** Lo que usamos de Web Serial (Chrome de la Mac). TypeScript no trae sus tipos. */
type SerialPortLike = SerialLike & {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
};
type SerialApi = {
  requestPort(): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
};

const serialApi = (): SerialApi | null =>
  (navigator as unknown as { serial?: SerialApi }).serial ?? null;

/** Este navegador puede hablar con una balanza (Chrome o Edge en la computadora). */
export const scaleSupported = () => serialApi() !== null;

let port: SerialPortLike | null = null;

async function open(p: SerialPortLike, baudRate: number) {
  try {
    await p.open({ baudRate });
  } catch (err) {
    // Ya estaba abierto (por ejemplo, otra pestaña de la app): se usa igual.
    if (!/already open/i.test(String((err as Error).message))) throw err;
  }
  port = p;
}

/** Ajustes > Dispositivos: elegir la balanza (el navegador muestra los puertos). */
export async function connectScale(baudRate: number): Promise<void> {
  const api = serialApi();
  if (!api) throw new Error("Este navegador no puede usar la balanza: usá Chrome en la Mac.");
  if (port) await port.close().catch(() => {});
  await open(await api.requestPort(), baudRate);
}

/** El puerto de la balanza: el abierto, o el que ya se autorizó antes en este navegador. */
async function scalePort(baudRate: number): Promise<SerialPortLike> {
  if (port) return port;
  const api = serialApi();
  const [known] = (await api?.getPorts()) ?? [];
  if (!known) throw new Error("Conectá la balanza en Ajustes > Dispositivos.");
  await open(known, baudRate);
  return known;
}

/** "Leer balanza" (F8): el peso estable en kilos. */
export async function readScale(cfg: { baudRate: number; command: string }): Promise<number> {
  const p = await scalePort(cfg.baudRate);
  return readStableWeight(p, { command: cfg.command || undefined, timeoutMs: 4000 });
}
