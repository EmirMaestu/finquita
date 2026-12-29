import { Printer, Share2 } from "lucide-react";
import { Button } from "../../ui/Button";
import { Page } from "../../ui/Page";
import { toast } from "../../ui/toast";

/** Comprobante de cierre: para imprimir o compartir. */
export function ClosingReceipt({ lines, onDone }: { lines: string[]; onDone?: () => void }) {
  const print = () => {
    const w = window.open("", "_blank", "width=420,height=640");
    if (!w) return window.print();
    w.document.write(
      `<pre style="font:12px/1.3 ui-monospace,Menlo,monospace">${lines.join("\n").replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</pre>`,
    );
    w.document.close();
    w.print();
  };
  const share = async () => {
    const text = lines.join("\n");
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) await nav.share({ title: "Cierre de caja", text }).catch(() => {});
    else {
      // Se avisa "copiado" solo si se pudo copiar.
      const ok = await (
        navigator.clipboard?.writeText(text).then(() => true) ?? Promise.resolve(false)
      ).catch(() => false);
      toast(
        ok
          ? { text: "Copiado: pegalo en WhatsApp o en un mail." }
          : { text: "No se pudo copiar: usá Imprimir.", tone: "error" },
      );
    }
  };
  // Un solo nombre, "cierre de caja", como el comprobante; en el historial va dentro del panel
  // (h2: la página ya tiene su título).
  const receipt = (
    <pre
      role="document"
      aria-label="Comprobante de cierre"
      className="m-0 overflow-x-auto rounded-card bg-neutro p-5 font-mono text-sm leading-snug"
    >
      {lines.join("\n")}
    </pre>
  );
  const actions = (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="secondary" icon={<Printer aria-hidden />} onClick={print}>
        Imprimir
      </Button>
      <Button variant="secondary" icon={<Share2 aria-hidden />} onClick={() => void share()}>
        Compartir
      </Button>
    </div>
  );
  if (!onDone)
    return (
      <div className="flex flex-col gap-4 p-5">
        <h2 className="pui-title pui-title--sm">Cierre de caja</h2>
        {receipt}
        {actions}
      </div>
    );
  return (
    <Page width="form">
      <div className="flex flex-col items-center gap-4 pt-4 text-center">
        <span className="pui-done" aria-hidden>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h1 className="pui-title pui-title--screen">Cierre de caja</h1>
        <p className="text-texto-suave">El turno quedó cerrado. Este es el comprobante.</p>
      </div>
      {receipt}
      {actions}
      <Button size="lg" onClick={onDone}>
        Volver a Caja
      </Button>
    </Page>
  );
}
