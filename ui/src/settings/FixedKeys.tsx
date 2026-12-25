type Keys = readonly (readonly [does: string, ...keys: string[]])[];

/** Teclas que no se pueden cambiar, de toda la biblioteca. */
export const LIBRARY_KEYS: Keys = [
  ["Buscar", "Ctrl + F"],
  ["Atrás y adelante", "Alt + ←", "Alt + →"],
  ["Cerrar, quitar la búsqueda o subir un nivel", "Esc"],
  ["Moverse por la lista", "Flechas"],
  ["Saltar a un nombre", "Sus primeras letras"],
  ["Abrir el cómic", "Intro"],
  ["Ver sus detalles", "Clic derecho", "Tecla de menú"],
  ["Elegir varios", "Espacio", "Ctrl + clic"],
  ["Elegir desde uno hasta otro", "Mayús + flechas", "Mayús + clic"],
  ["Elegir todos los que se ven", "Ctrl + A"],
  ["Cambiar el orden a mano en una colección", "Ctrl + flechas", "Arrastrar"],
  ["Tamaño de las portadas", "Ctrl + rueda"],
  ["Toda la aplicación a pantalla completa", "F11"],
];

/** Gestos y teclas del lector que tampoco cambian. */
export const READER_KEYS: Keys = [
  ["Pasar página", "Clic a los lados", "Rueda"],
  ["Mostrar u ocultar los controles", "Clic en el centro"],
  ["Acercar y alejar", "Ctrl + rueda"],
  ["Viñeta a viñeta", "Clic derecho"],
  ["Buscar en el texto de un PDF", "Ctrl + F"],
  ["Volver a la biblioteca", "Esc"],
];

export function FixedKeys({ keys }: { keys: Keys }) {
  return (
    <ul className="shortcuts">
      {keys.map(([does, ...names]) => (
        <li key={does}>
          <span>{does}</span>
          <span className="keys">
            {names.map((name) => (
              <kbd key={name}>{name}</kbd>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
