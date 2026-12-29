import { formatMoney, formatQty, newId } from "@mostrador/shared";
import { useQuery } from "@tanstack/react-query";
import { FileScan } from "lucide-react";
import { useRef, useState } from "react";
import { ApiError, api } from "../../data/api";
import { shrinkPhoto, upload } from "../../data/files";
import type { LocalProduct } from "../../data/types";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Sheet } from "../../ui/Sheet";
import { QuickCreateForm } from "../products/QuickCreate";

export type ScanLine = {
  description: string;
  supplierCode: string | null;
  qty: number;
  unitCostCents: number | null;
  productId: string | null;
  productName: string | null;
  match: "code" | "name" | null;
};

export type ScanResult = {
  supplierId: string | null;
  supplierName: string | null;
  invoiceNumber: string | null;
  date: string | null;
  totalCents: number | null;
  lines: ScanLine[];
};

type Scan = {
  id: string;
  status: "pending" | "done" | "error";
  error: string | null;
  result: ScanResult | null;
};

/** Si está la clave del modelo de visión en el servidor (si no, el botón no aparece). */
export function useScanAvailable(): boolean {
  const q = useQuery({
    queryKey: ["scan-available"],
    queryFn: () => api<{ available: boolean }>("/api/receipt-scans/available"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return q.data?.available ?? false;
}

/**
 * "Cargar desde foto": se saca foto o se sube el PDF de la factura o el remito; el sistema
 * propone proveedor, líneas y total para revisar. No confirma nada solo.
 */
export function ScanFromPhoto({ onResult }: { onResult: (r: ScanResult, fileId: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<null | "uploading" | "reading">(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (file: File) => {
    setError(null);
    setState("uploading");
    try {
      const pdf = file.type === "application/pdf";
      // Más grande que la foto del remito: tiene que leerse la letra chica.
      const blob = pdf ? file : await shrinkPhoto(file, 2000);
      const fileId = newId();
      if (!(await upload(fileId, blob, pdf ? "application/pdf" : blob.type || "image/jpeg")))
        throw new Error("No se pudo subir: revisá la conexión.");
      const { id } = await api<{ id: string }>("/api/receipt-scans", { body: { fileId } });
      setState("reading");
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await api<Scan>(`/api/receipt-scans/${id}`);
        if (s.status === "done" && s.result) {
          onResult(s.result, fileId);
          setState(null);
          return;
        }
        if (s.status === "error") throw new Error(s.error ?? "No se pudo leer el comprobante.");
      }
      throw new Error("Tardó demasiado: probá de nuevo.");
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "No se pudo leer.");
      setState(null);
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        className="hidden"
        aria-label="Foto o PDF de la factura"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run(f);
        }}
      />
      <Button
        variant="secondary"
        icon={<FileScan />}
        busy={state !== null}
        busyLabel={state === "uploading" ? "Subiendo…" : "Leyendo la factura…"}
        onClick={() => input.current?.click()}
      >
        Cargar desde foto
      </Button>
      {error && (
        <Notice tone="error" role="alert" className="basis-full">
          {error}
        </Notice>
      )}
    </>
  );
}

/** Lo que la foto trajo y no se relacionó con ningún producto: alta rápida. */
export function NewFromScan({
  items,
  onCreated,
}: {
  items: ScanLine[];
  onCreated: (item: ScanLine, p: LocalProduct) => void;
}) {
  const [creating, setCreating] = useState<ScanLine | null>(null);
  if (!items.length) return null;
  return (
    <Card
      label="Productos nuevos"
      title="Productos nuevos de la factura"
      detail="No los encontramos en tu lista. Dalos de alta para sumarlos a esta compra."
    >
      <List divided label="Para dar de alta">
        {items.map((i) => (
          <Row
            key={i.description}
            title={i.description}
            detail={[
              `Cantidad ${formatQty(i.qty)}`,
              i.unitCostCents != null && `${formatMoney(i.unitCostCents)} cada uno`,
              i.supplierCode && `cód. ${i.supplierCode}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            actions={
              <Button variant="secondary" size="sm" onClick={() => setCreating(i)}>
                Alta rápida
              </Button>
            }
          />
        ))}
      </List>
      {creating && (
        <Sheet open onClose={() => setCreating(null)} title={`Alta: ${creating.description}`}>
          <QuickCreateForm
            code={null}
            withStock={false}
            submitLabel="Dar de alta"
            onCancel={() => setCreating(null)}
            onCreated={(p) => {
              onCreated(creating, p);
              setCreating(null);
            }}
          />
        </Sheet>
      )}
    </Card>
  );
}
