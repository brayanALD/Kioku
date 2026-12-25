// Páginas guardadas en la tarjeta gráfica. Solo están las pedidas: nunca más de ocho.
import type { PageSize } from "../../engine";
import type { PageImage } from "../../pageImages";

export type LoadPage = (
  page: number,
  urgent: boolean,
  signal: AbortSignal,
) => Promise<PageImage>;

export const MAX_PAGES = 8;
/** Una textura mayor no aporta detalle y puede no caber en equipos modestos. */
const MAX_SIDE = 4096;
/** Solo se rehace una página si va a verse bastante más grande que antes. */
const WORTH_REDOING = 1.2;

interface Entry {
  closing: AbortController;
  image: PageImage | null;
  texture: WebGLTexture | null;
  edges: Edges | null;
  /** Alto de la textura que se ha pedido, en píxeles. */
  preparing: number;
  /** Imagen lista, a la espera de un momento sin movimiento para enviarla. */
  waiting: ImageBitmap | null;
  failed: boolean;
}

export interface Wanted {
  page: number;
  /** Alto al que se verá, en píxeles de pantalla. */
  height: number;
  urgent: boolean;
}

export class PageTextures {
  private readonly entries = new Map<number, Entry>();
  private readonly limit: number;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly loadPage: LoadPage,
    private readonly onChange: (page: number, failed: boolean) => void,
  ) {
    // Preguntarlo obliga a esperar a la tarjeta gráfica: basta con una vez.
    this.limit = Math.min(MAX_SIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  }

  /** Deja solo estas páginas y prepara las que falten, por orden. */
  want(pages: readonly Wanted[]) {
    const kept = pages.slice(0, MAX_PAGES);
    for (const [page, entry] of this.entries) {
      if (kept.some((wanted) => wanted.page === page)) continue;
      this.drop(entry);
      this.entries.delete(page);
    }
    for (const wanted of kept) {
      const entry = this.entries.get(wanted.page);
      if (!entry) void this.load(wanted);
      else if (entry.image && this.sideFor(entry.image.size, wanted.height) > entry.preparing * WORTH_REDOING) {
        void this.prepare(entry, entry.image, wanted);
      }
    }
  }

  get(page: number) {
    const entry = this.entries.get(page);
    return entry?.texture && entry.image && entry.edges
      ? { texture: entry.texture, size: entry.image.size, edges: entry.edges }
      : null;
  }

  /** Ya se puede mostrar, o se sabe que nunca se podrá. */
  isSettled(page: number): boolean {
    const entry = this.entries.get(page);
    return !!entry && (entry.texture !== null || entry.waiting !== null || entry.failed);
  }

  /**
   * Envía imágenes a la tarjeta gráfica: todas las de `needed`, o una cualquiera si
   * no se indica. Es lo único que puede dar un tirón, así que se elige el momento.
   */
  upload(needed?: readonly number[]): boolean {
    for (const [page, entry] of this.entries) {
      if (!entry.waiting || (needed && !needed.includes(page))) continue;
      this.send(entry, entry.waiting);
      if (!needed) return true;
    }
    return false;
  }

  dispose() {
    for (const entry of this.entries.values()) this.drop(entry);
    this.entries.clear();
  }

  private sideFor([width, height]: PageSize, wanted: number): number {
    return Math.round(Math.min(wanted, height, this.limit, (this.limit * height) / width));
  }

  private async load(wanted: Wanted) {
    const entry: Entry = {
      closing: new AbortController(),
      image: null,
      edges: null,
      texture: null,
      preparing: 0,
      waiting: null,
      failed: false,
    };
    this.entries.set(wanted.page, entry);
    try {
      const image = await this.loadPage(wanted.page, wanted.urgent, entry.closing.signal);
      if (entry.closing.signal.aborted) return image.release();
      entry.image = image;
      await this.prepare(entry, image, wanted);
      image.release();
    } catch {
      this.fail(entry, wanted.page);
    }
  }

  private async prepare(entry: Entry, image: PageImage, { page, height: wanted, urgent }: Wanted) {
    const height = this.sideFor(image.size, wanted);
    const width = Math.max(1, Math.round((image.size[0] * height) / image.size[1]));
    entry.preparing = height;
    try {
      const bitmap = await image.resize(width, height, urgent);
      // Mientras tanto pudo cerrarse la página o pedirse otra mayor.
      if (entry.closing.signal.aborted || entry.preparing !== height) return bitmap.close();
      entry.waiting?.close();
      entry.waiting = bitmap;
      this.onChange(page, false);
    } catch {
      this.fail(entry, page);
    }
  }

  private fail(entry: Entry, page: number) {
    if (entry.closing.signal.aborted || entry.texture) return;
    entry.failed = true;
    this.onChange(page, true);
  }

  private send(entry: Entry, bitmap: ImageBitmap) {
    const { gl } = this;
    if (entry.texture) gl.deleteTexture(entry.texture);
    entry.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, entry.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    // Copias menores: evitan destellos en las zonas que se ven más pequeñas.
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    entry.waiting = null;
    entry.edges = edgeColors(bitmap);
    bitmap.close();
  }

  private drop(entry: Entry) {
    entry.closing.abort();
    entry.waiting?.close();
    if (entry.texture) this.gl.deleteTexture(entry.texture);
  }
}

/** Colores medios de los bordes, de 0 a 1. Llenan los márgenes de una página más corta. */
export interface Edges {
  topAndBottom: number[];
  sides: number[];
}

let strip: OffscreenCanvasRenderingContext2D | null = null;

function edgeColors(bitmap: ImageBitmap): Edges {
  strip ??= new OffscreenCanvas(4, 1).getContext("2d", { willReadFrequently: true });
  const { width, height } = bitmap;
  const [tall, wide] = [Math.max(1, Math.round(height * 0.01)), Math.max(1, Math.round(width * 0.01))];
  strip?.drawImage(bitmap, 0, 0, width, tall, 0, 0, 1, 1);
  strip?.drawImage(bitmap, 0, height - tall, width, tall, 1, 0, 1, 1);
  strip?.drawImage(bitmap, 0, 0, wide, height, 2, 0, 1, 1);
  strip?.drawImage(bitmap, width - wide, 0, wide, height, 3, 0, 1, 1);
  const data = strip?.getImageData(0, 0, 4, 1).data ?? [];
  const color = (point: number) => [0, 1, 2].map((channel) => (data[point * 4 + channel] ?? 255) / 255);
  return { topAndBottom: [...color(0), ...color(1)], sides: [...color(2), ...color(3)] };
}
