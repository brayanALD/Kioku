/** Color propio de la marca: no cambia con el acento elegido. */
const VERMILION = "#e5412b";

/** Globo de progreso: bocadillo y anillo de lectura. Usa el color del texto. */
export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" strokeWidth="14" aria-hidden="true">
      <path fill="currentColor" d="M29 76L23 115L59 97Z" />
      <circle cx="60" cy="54" r="40" stroke="currentColor" strokeDasharray="151.4 251.4" transform="rotate(49 60 54)" />
      <circle cx="60" cy="54" r="40" stroke={VERMILION} strokeDasharray="88 251.4" transform="rotate(-86 60 54)" />
    </svg>
  );
}
