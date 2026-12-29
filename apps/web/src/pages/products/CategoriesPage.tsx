import { formatPercent, plural } from "@mostrador/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { NoPermissionFor } from "../../app/guards";
import { useCan } from "../../app/session";
import { ApiError, api } from "../../data/api";
import { Button } from "../../ui/Button";
import { SelectField, TextField, Toggle } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Page, PageHeader } from "../../ui/Page";
import { Sheet } from "../../ui/Sheet";
import { ErrorState, SkeletonList } from "../../ui/States";
import { toast } from "../../ui/toast";

type Category = {
  id: string;
  name: string;
  parentId: string | null;
  defaultMarginBp: number | null;
  ageRestricted: boolean;
  tracksExpiry: boolean;
  products: number;
  children?: Category[];
};

/** Categorías en dos niveles, con la ganancia por defecto de cada una. */
export function CategoriesPage() {
  const can = useCan("change_prices");
  const q = useQuery({
    queryKey: ["categories"],
    queryFn: () => api<Category[]>("/api/categories"),
  });
  const [form, setForm] = useState<{ c: Category | null; parentId: string | null } | null>(null);
  if (!can) return <NoPermissionFor perm="change_prices" />;
  return (
    <Page width="list">
      <PageHeader
        title="Categorías"
        back={{ label: "Volver a Productos", to: "/productos" }}
        detail="Con la ganancia que se usa al cargar un producto. Dos niveles: rubro y subrubro."
        actions={
          <Button icon={<Plus aria-hidden />} onClick={() => setForm({ c: null, parentId: null })}>
            Nueva categoría
          </Button>
        }
      />
      {q.isPending ? (
        <SkeletonList rows={6} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        <List card label="Categorías">
          {q.data.map((p) => (
            <Row
              key={p.id}
              title={p.name}
              detail={[
                p.defaultMarginBp != null
                  ? `${formatPercent(p.defaultMarginBp)} de ganancia`
                  : "Sin ganancia por defecto",
                p.products ? plural(p.products, "producto", "productos") : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              actions={
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Agregar un subrubro a ${p.name}`}
                    onClick={() => setForm({ c: null, parentId: p.id })}
                  >
                    Subrubro
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Editar ${p.name}`}
                    onClick={() => setForm({ c: p, parentId: null })}
                  >
                    Editar
                  </Button>
                </>
              }
              below={
                p.children?.length ? (
                  <ul className="m-0 mb-3 ml-5 list-none border-l-2 border-borde p-0 pl-2">
                    {p.children.map((ch) => (
                      <li key={ch.id} className="flex min-h-12 items-center gap-3 pr-3 pl-3">
                        <span className="min-w-0 flex-1">
                          {ch.name}
                          <span className="block text-sm text-texto-suave">
                            {ch.defaultMarginBp != null
                              ? `${formatPercent(ch.defaultMarginBp)} de ganancia`
                              : p.defaultMarginBp != null
                                ? `Usa la del rubro: ${formatPercent(p.defaultMarginBp)}`
                                : "Sin ganancia por defecto"}
                            {ch.products
                              ? ` · ${plural(ch.products, "producto", "productos")}`
                              : ""}
                          </span>
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Editar ${ch.name}`}
                          onClick={() => setForm({ c: ch, parentId: p.id })}
                        >
                          Editar
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : undefined
              }
            />
          ))}
        </List>
      )}
      {form && (
        <CategoryForm
          category={form.c}
          parentId={form.parentId}
          parents={(q.data ?? []).filter((p) => p.id !== form.c?.id)}
          onClose={() => setForm(null)}
        />
      )}
    </Page>
  );
}

function CategoryForm({
  category,
  parentId,
  parents,
  onClose,
}: {
  category: Category | null;
  parentId: string | null;
  parents: Category[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(category?.name ?? "");
  const [parent, setParent] = useState(category?.parentId ?? parentId ?? "");
  const [margin, setMargin] = useState(
    category?.defaultMarginBp != null ? String(category.defaultMarginBp / 100) : "",
  );
  const [adult, setAdult] = useState(category?.ageRestricted ?? false);
  const [expiry, setExpiry] = useState(category?.tracksExpiry ?? false);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const m = margin.trim() ? Number(margin.replace(",", ".")) : null;
      if (m !== null && !Number.isFinite(m))
        throw new Error("Ganancia: poné un porcentaje, por ejemplo 40.");
      const body = {
        name: name.trim(),
        parentId: parent || null,
        defaultMarginBp: m === null ? null : Math.round(m * 100),
        ageRestricted: adult,
        tracksExpiry: expiry,
      };
      return category
        ? api(`/api/categories/${category.id}`, { method: "PATCH", body })
        : api("/api/categories", { body });
    },
    onSuccess: async () => {
      toast({ text: category ? "Categoría guardada" : `Categoría creada: ${name.trim()}` });
      await qc.invalidateQueries({ queryKey: ["categories"] });
      onClose();
    },
    onError: (e) =>
      setError(e instanceof ApiError || e instanceof Error ? e.message : "No se pudo guardar."),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={category ? `Editar ${category.name}` : "Nueva categoría"}
      error={error}
      footer={
        <Button
          className="flex-1"
          disabled={!name.trim()}
          busy={save.isPending}
          busyLabel="Guardando…"
          onClick={() => save.mutate()}
        >
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej.: Lácteos"
        />
        <SelectField label="Dentro de" value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">Es un rubro principal</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Ganancia por defecto (%)"
          inputMode="decimal"
          value={margin}
          onChange={(e) => setMargin(e.target.value)}
          placeholder="Ej.: 40"
          hint="Sobre el costo. Vacío: hereda la del rubro o la general."
        />
        <Toggle label="Mayores de 18" checked={adult} onChange={setAdult} />
        <Toggle label="Controla vencimientos" checked={expiry} onChange={setExpiry} />
      </div>
    </Sheet>
  );
}
