import { formatMoney } from "@mostrador/shared";
import { Camera, ScanBarcode } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { useViewport } from "../../app/useViewport";
import { findByCode } from "../../data/catalog";
import type { LocalProduct } from "../../data/types";
import { beep } from "../../scan/beep";
import { scanRouter } from "../../scan/GlobalScan";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { Page, PageHeader } from "../../ui/Page";
import { EmptyState } from "../../ui/States";
import { toast } from "../../ui/toast";
import { QuickCreateForm } from "./QuickCreate";

type Loaded = { id: string; name: string; code: string | null; priceCents: number };

/**
 * Modo carga: pistola en la Mac o cámara en el iPhone. El código ya aparece puesto,
 * nombre, precio, Enter y el siguiente.
 */
export function LoadModePage() {
  const canPrices = useCan("change_prices");
  const canSell = useCan("sell");
  const canCreate = canPrices || canSell;
  const { layout } = useViewport();
  const phone = layout === "phone";
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Desde "El código … no está cargado › Cargarlo" se llega con el código ya puesto.
  const [code, setCode] = useState<string | null>(() => params.get("codigo"));
  const [existing, setExisting] = useState<LocalProduct | null>(null);
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  useEffect(() => {
    if (params.get("codigo")) setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    return scanRouter.claim(async (c) => {
      scanRouter.closeCamera();
      const p = await findByCode(c);
      if (p) {
        beep("error");
        setExisting(p);
        setCode(null);
        return;
      }
      beep("ok");
      setExisting(null);
      setCode(c);
    });
  }, []);

  if (!canCreate) return <NoPermissionFor perm="change_prices" />;
  return (
    <Page width="list">
      <PageHeader
        title="Modo carga"
        detail={
          phone
            ? "Escaneá con la cámara, poné nombre y precio, y seguí con el próximo."
            : "Escaneá con la pistola: el código aparece solo. Nombre, precio, Enter y el siguiente."
        }
        actions={
          <Button variant="outline" onClick={() => navigate("/productos")}>
            Terminar
          </Button>
        }
      />

      <Card label="Producto a cargar">
        {existing ? (
          <div className="flex flex-col gap-4">
            <Notice tone="warn" title="Ese código ya está cargado">
              {existing.name} · {formatMoney(existing.priceCents)}
            </Notice>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => navigate(`/productos/${existing.id}`)}>
                Ver ficha
              </Button>
              <Button
                onClick={() => {
                  setExisting(null);
                  if (phone) scanRouter.openCamera();
                }}
              >
                Seguir cargando
              </Button>
            </div>
          </div>
        ) : code !== null ? (
          <QuickCreateForm
            code={code || null}
            submitLabel={phone ? "Guardar y escanear otro" : "Guardar · Enter"}
            onCancel={() => setCode(null)}
            onCreated={(p) => {
              setLoaded((l) => [{ id: p.id, name: p.name, code, priceCents: p.priceCents }, ...l]);
              toast({ text: `Cargado: ${p.name}` });
              setCode(null);
              if (phone) scanRouter.openCamera();
            }}
          />
        ) : (
          <EmptyState
            icon={<ScanBarcode />}
            title="Escaneá el próximo producto"
            body={phone ? undefined : "La pistola escanea sin tocar nada."}
            action={
              <>
                {phone && (
                  <Button
                    size="lg"
                    icon={<Camera aria-hidden />}
                    onClick={() => scanRouter.openCamera()}
                  >
                    Abrir la cámara
                  </Button>
                )}
                <Button variant={phone ? "ghost" : "secondary"} onClick={() => setCode("")}>
                  Cargar sin código
                </Button>
              </>
            }
          />
        )}
      </Card>

      {loaded.length > 0 && (
        <Card flush label="Cargados ahora" title={`Cargados ahora · ${loaded.length}`}>
          <List divided className="border-t border-borde px-2">
            {loaded.map((l) => (
              <Row
                key={l.id}
                title={l.name}
                detail={l.code || "Sin código"}
                trailing={formatMoney(l.priceCents)}
              />
            ))}
          </List>
        </Card>
      )}
    </Page>
  );
}
