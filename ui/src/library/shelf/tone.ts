// De qué color encuadernar un cómic, según los puntos de su portada.
import type { Color } from "../../reader/book/renderer";

/** Mientras no se conoce, y si la portada no se puede leer. */
export const PLAIN: Color = [0.3, 0.22, 0.17];

/** Tono más presente entre los puntos con color, tan oscuro como una tela teñida. */
export function clothColor(points: ArrayLike<number>): Color {
  const tones = new Map<number, [weight: number, r: number, g: number, b: number]>();
  for (let point = 0; point < points.length; point += 4) {
    const [r = 0, g = 0, b = 0] = [points[point], points[point + 1], points[point + 2]];
    const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
    const vivid = high === 0 ? 0 : (high - low) / high;
    const hue =
      high === low
        ? 0
        : high === r
          ? ((g - b) / (high - low) + 6) % 6
          : high === g
            ? (b - r) / (high - low) + 2
            : (r - g) / (high - low) + 4;
    const tone = vivid < 0.15 ? -1 : Math.floor(hue * 2);
    const weight = (0.15 + vivid) * (0.3 + high / 255);
    const sum = tones.get(tone) ?? [0, 0, 0, 0];
    tones.set(tone, [sum[0] + weight, sum[1] + r * weight, sum[2] + g * weight, sum[3] + b * weight]);
  }
  const main = [...tones.values()].sort((a, b) => b[0] - a[0])[0];
  if (!main) return PLAIN;
  const [weight, ...sums] = main;
  const color = sums.map((sum) => sum / weight / 255) as [number, number, number];
  // Nunca tan claro que compita con las páginas ni que esconda el título del lomo.
  const scale = Math.min(1, 0.5 / Math.max(...color, 0.01));
  return [color[0] * scale, color[1] * scale, color[2] * scale];
}
