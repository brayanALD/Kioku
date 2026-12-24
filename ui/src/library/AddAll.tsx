import type { Collection } from "../engine";

interface AddAllProps {
  collections: Collection[];
  count: number;
  onAdd: (collection: number) => void;
  onCreate: () => void;
}

/** Añade a una colección todos los cómics que se están viendo. */
export function AddAll({ collections, count, onAdd, onCreate }: AddAllProps) {
  return (
    <select
      className="select"
      value=""
      aria-label="Añadir a una colección los cómics mostrados"
      onChange={({ target: { value } }) => (value === "new" ? onCreate() : onAdd(Number(value)))}
    >
      <option value="" disabled>
        {count === 1 ? "Añadir a colección…" : `Añadir los ${count} a colección…`}
      </option>
      {collections.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="new">Nueva colección…</option>
    </select>
  );
}
