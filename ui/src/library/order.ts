// Orden a mano: cambiar un cómic de sitio en su colección. No conoce React.

/**
 * Lleva unos elementos delante de otro, o al final si `before` es `null`. Entre ellos
 * conservan su orden.
 */
export function moveBefore(order: readonly number[], moved: readonly number[], before: number | null): number[] {
  const chosen = new Set(moved);
  const taken = order.filter((id) => chosen.has(id));
  // Si el destino también se mueve, vale el primero de después que se queda.
  let anchor = before === null ? order.length : order.indexOf(before);
  while (anchor < order.length && chosen.has(order[anchor] ?? 0)) anchor++;
  const target = order[anchor];
  const rest = order.filter((id) => !chosen.has(id));
  const at = target === undefined ? rest.length : rest.indexOf(target);
  return [...rest.slice(0, at), ...taken, ...rest.slice(at)];
}
