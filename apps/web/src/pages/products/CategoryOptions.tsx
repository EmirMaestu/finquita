type Node = { id: string; name: string; children?: { id: string; name: string }[] };

/** Las categorías para un `<select>`, planas y con su rubro adelante ("Almacén › Infusiones"). */
export function CategoryOptions({ categories }: { categories?: Node[] }) {
  return (categories ?? []).flatMap((c) => [
    <option key={c.id} value={c.id}>
      {c.name}
    </option>,
    ...(c.children ?? []).map((ch) => (
      <option key={ch.id} value={ch.id}>
        {c.name} › {ch.name}
      </option>
    )),
  ]);
}
