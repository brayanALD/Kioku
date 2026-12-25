// Grano del papel, calculado una sola vez como un mosaico que se repite sin costuras.

export const GRAIN_SIZE = 256;

/** Ruido suave que encaja consigo mismo por los cuatro lados. */
function smoothNoise(columns: number, rows: number, seed: number): (x: number, y: number) => number {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const values = Array.from({ length: columns * rows }, random);
  const at = (x: number, y: number) => values[(y % rows) * columns + (x % columns)] ?? 0.5;
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [u, v] = [(x / GRAIN_SIZE) * columns, (y / GRAIN_SIZE) * rows];
    const [column, row] = [Math.floor(u), Math.floor(v)];
    const [across, down] = [ease(u - column), ease(v - row)];
    const top = at(column, row) * (1 - across) + at(column + 1, row) * across;
    const bottom = at(column, row + 1) * (1 - across) + at(column + 1, row + 1) * across;
    return top * (1 - down) + bottom * down;
  };
}

/** Un byte por punto. Su media es la mitad exacta: el papel no aclara ni oscurece. */
export function grain(): Uint8Array<ArrayBuffer> {
  const layers = [smoothNoise(24, 110, 7), smoothNoise(100, 30, 11), smoothNoise(200, 200, 13)];
  const values = Array.from({ length: GRAIN_SIZE ** 2 }, (_, index) => {
    const [x, y] = [index % GRAIN_SIZE, Math.floor(index / GRAIN_SIZE)];
    return layers.reduce((sum, layer) => sum + layer(x, y), 0) / layers.length;
  });
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Uint8Array.from(values, (value) => Math.round(Math.min(Math.max(value - mean + 0.5, 0), 1) * 255));
}
