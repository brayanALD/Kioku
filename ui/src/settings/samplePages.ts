// Páginas de muestra para ver el modo libro sin abrir un cómic. Se dibujan aquí mismo.
import { openPage } from "../pageImages";
import type { LoadPage } from "../reader/book/textures";

export const SAMPLE_PAGES = 6;
const [WIDTH, HEIGHT] = [800, 1200];
const GUTTER = 28;

/** Cielo de arriba abajo, montañas y astro de cada viñeta. */
const SCENES = [
  ["#f7c873", "#e8694a", "#7a2f45", "#fff3d6"],
  ["#8fd3e0", "#3b8ea5", "#17405c", "#fdfdf5"],
  ["#2b2d63", "#6a4c93", "#17162f", "#ffe9a8"],
  ["#c9e4b4", "#5fa777", "#1f4d3f", "#fff8dc"],
  ["#f3b6a5", "#c85c7c", "#4b1f45", "#ffe3cf"],
] as const;

/** Viñetas de cada página: x, y, ancho y alto, en partes de la página. */
const GRIDS = [
  [[0, 0, 1, 0.42], [0, 0.42, 0.5, 0.3], [0.5, 0.42, 0.5, 0.3], [0, 0.72, 1, 0.28]],
  [[0, 0, 0.6, 0.34], [0.6, 0, 0.4, 0.34], [0, 0.34, 1, 0.36], [0, 0.7, 0.45, 0.3], [0.45, 0.7, 0.55, 0.3]],
  [[0, 0, 1, 0.62], [0, 0.62, 0.33, 0.38], [0.33, 0.62, 0.34, 0.38], [0.67, 0.62, 0.33, 0.38]],
] as const;

function drawPage(context: OffscreenCanvasRenderingContext2D, page: number) {
  context.fillStyle = "#f6f3ec";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  const grid = GRIDS[page % GRIDS.length] ?? GRIDS[0];
  grid.forEach(([x, y, width, height], index) => {
    const [area, margin] = [[WIDTH - GUTTER * 2, HEIGHT - GUTTER * 2] as const, GUTTER / 3];
    const box = {
      x: GUTTER + x * area[0] + margin,
      y: GUTTER + y * area[1] + margin,
      width: width * area[0] - margin * 2,
      height: height * area[1] - margin * 2,
    };
    const [sky, haze, land, orb] = SCENES[(page * 2 + index) % SCENES.length] ?? SCENES[0];
    context.save();
    context.beginPath();
    context.rect(box.x, box.y, box.width, box.height);
    context.clip();
    const light = context.createLinearGradient(0, box.y, 0, box.y + box.height);
    light.addColorStop(0, sky);
    light.addColorStop(1, haze);
    context.fillStyle = light;
    context.fillRect(box.x, box.y, box.width, box.height);
    context.fillStyle = orb;
    context.beginPath();
    const size = Math.min(box.width, box.height) * 0.15;
    context.arc(box.x + box.width * (0.25 + ((page + index) % 3) * 0.25), box.y + box.height * 0.34, size, 0, 7);
    context.fill();
    context.fillStyle = land;
    context.beginPath();
    context.moveTo(box.x, box.y + box.height);
    for (let step = 0; step <= 6; step++) {
      const rise = 0.2 + 0.28 * Math.abs(Math.sin(step * 1.9 + page + index * 2));
      context.lineTo(box.x + (box.width * step) / 6, box.y + box.height * (1 - rise));
    }
    context.lineTo(box.x + box.width, box.y + box.height);
    context.fill();
    context.restore();
    context.lineWidth = 5;
    context.strokeStyle = "#1a191d";
    context.strokeRect(box.x, box.y, box.width, box.height);
  });
}

export const loadSample: LoadPage = async (page) => {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo dibujar la muestra");
  drawPage(context, page);
  return openPage(await canvas.convertToBlob({ type: "image/png" }), true);
};
