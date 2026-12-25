import type { ReactNode } from "react";
import { Logo } from "../Logo";
import type { Place } from "./places";

/** Explica por qué un lugar no tiene cómics. */
export function EmptyPlace({ place, name, query }: { place: Place; name: string; query: string | null }) {
  if (query !== null) {
    return (
      <Empty title="Sin resultados">
        <p>
          En {name}, ningún cómic contiene "{query.trim()}" en su nombre, serie, autor, editorial o género.
        </p>
      </Empty>
    );
  }
  if (place.kind === "favorites") {
    return (
      <Empty title="Aún no tienes favoritos">
        <p>Márcalos desde los Detalles de un cómic.</p>
      </Empty>
    );
  }
  if (place.kind === "recent") {
    return (
      <Empty title="Aún no has leído nada">
        <p>Los cómics que abras aparecerán aquí.</p>
      </Empty>
    );
  }
  return (
    <Empty title="Aquí no hay cómics">
      <p>Añádelos desde sus Detalles, o todos a la vez desde una serie o una búsqueda.</p>
    </Empty>
  );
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
