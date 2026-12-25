import { BookCopy, FilterX, X } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "../Logo";
import type { Place } from "./places";

interface Props {
  place: Place;
  name: string;
  query: string;
  filtered: boolean;
  /** Se piden los que no están en su sitio, y están todos. */
  nothingLost: boolean;
  /** Cómics que sí aparecen en el resto de la biblioteca. */
  everywhere: number;
  onEverywhere: () => void;
  onUnfilter: () => void;
  onClearSearch: () => void;
}

/** Explica por qué no se ve nada y qué se puede hacer. */
export function EmptyPlace(props: Props) {
  const { place, name, query, filtered, nothingLost, everywhere, onEverywhere, onUnfilter, onClearSearch } = props;
  if (nothingLost) {
    return (
      <Empty title="No falta ningún cómic">
        <p>Todos están en su sitio, según la última revisión.</p>
        <button className="button primary" onClick={onUnfilter}>
          <BookCopy />
          Ver la biblioteca
        </button>
      </Empty>
    );
  }
  if (query !== "" || filtered) {
    return (
      <Empty title="Sin resultados">
        <p>
          En {name} no hay ningún cómic{query !== "" && ` con «${query}»`}
          {filtered && " que cumpla estos filtros"}.
          {query !== "" && !filtered && " Se ha buscado en todos sus datos, sus colecciones y el nombre del archivo."}
        </p>
        <div className="empty-actions">
          {everywhere > 0 && (
            <button className="button primary" onClick={onEverywhere}>
              <BookCopy />
              Ver {everywhere === 1 ? "el único" : `los ${everywhere}`} de toda la biblioteca
            </button>
          )}
          {query !== "" && (
            <button className="button" onClick={onClearSearch}>
              <X />
              Borrar la búsqueda
            </button>
          )}
          {filtered && (
            <button className="button" onClick={onUnfilter}>
              <FilterX />
              Quitar filtros
            </button>
          )}
        </div>
      </Empty>
    );
  }
  switch (place.kind) {
    case "favorites":
      return (
        <Empty title="Aún no tienes favoritos">
          <p>Márcalos desde los Detalles de un cómic, o varios a la vez con Seleccionar.</p>
        </Empty>
      );
    case "recent":
      return (
        <Empty title="Aún no has leído nada">
          <p>Los cómics que abras aparecerán aquí.</p>
        </Empty>
      );
    case "groups":
      return (
        <Empty title="Aquí no hay nada todavía">
          <p>Completa los datos de tus cómics en Detalles → Editar datos.</p>
        </Empty>
      );
    default:
      return (
        <Empty title="Aquí no hay cómics">
          <p>Selecciona los que quieras con Ctrl + clic y pulsa Organizar → Añadir a {name}.</p>
        </Empty>
      );
  }
}

export function Empty({ title, logo = false, children }: { title: string; logo?: boolean; children: ReactNode }) {
  return (
    <div className="empty">
      {logo && <Logo size={104} />}
      <h2>{title}</h2>
      {children}
    </div>
  );
}
