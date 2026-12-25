// Dibuja el libro con WebGL2. No sabe de cómics, de React ni de tiempo.
import { camera, leafReach, mirrored, SEGMENTS, sheet, turningSheet, type Profile } from "./geometry";
import { grain, GRAIN_SIZE } from "./grain";
import type { BookLook, Light } from "./look";
import type { Area } from "./pages";
import { FRAGMENT, SURFACE, VERTEX } from "./shaders";

/** Cara lista para dibujar. Sin textura es papel en blanco. */
export interface Print {
  texture: WebGLTexture | null;
  area: Area;
  /** Comienzo y ancho de la parte de la imagen que se ve. */
  crop: readonly [start: number, width: number];
  /** Dos colores, de 0 a 1, para los márgenes de una página con otra proporción. */
  margins: readonly number[];
}

export interface Scene {
  /** Zona dibujada, en píxeles de la interfaz. */
  width: number;
  height: number;
  /** Ancho que tapa el panel, a la derecha. */
  reserved: number;
  /** Píxeles dibujados por cada uno de la interfaz. */
  ratio: number;
  pageHeight: number;
  zoom: number;
  pan: readonly [x: number, y: number];
  left: Print | null;
  right: Print | null;
  /** `turned` va de 0 (a la derecha) a 1 (a la izquierda). */
  leaf: { front: Print | null; back: Print | null; turned: number; twist: number } | null;
  /** Cuánto libro hay a cada lado, de 0 a 1: decide dónde queda centrado. */
  sides: readonly [left: number, right: number];
  /** Parte de las hojas que hay a cada lado, de 0 a 1. */
  sheets: readonly [left: number, right: number];
  look: BookLook;
  /** Variación del brillo de la luz en este instante; 1 es la habitual. */
  glow: number;
}

interface Lamp {
  /** Altura sobre la mesa. */
  height: number;
  color: readonly [number, number, number];
  /** Luz que llega a todas partes. */
  ambient: number;
  /** Cuánto se concentra en un punto. */
  focus: number;
  /** Proyecta la sombra de una ventana. */
  window: boolean;
}

const LAMPS: Record<Light, Lamp> = {
  neutral: { height: 2.6, color: [1, 1, 1], ambient: 0.42, focus: 0, window: false },
  lamp: { height: 1.5, color: [1.06, 0.93, 0.74], ambient: 0.2, focus: 0.55, window: false },
  candle: { height: 0.95, color: [1.14, 0.84, 0.52], ambient: 0.1, focus: 1.05, window: false },
  window: { height: 2.1, color: [1.07, 1, 0.88], ambient: 0.34, focus: 0, window: true },
};

const NAMES = [
  "uCamera", "uTop", "uBottom", "uHeight", "uSurface", "uSolid",
  "uFront", "uBack", "uFrontArea", "uBackArea", "uFrontCrop", "uBackCrop", "uFrontMargin", "uBackMargin", "uFlipped", "uGrain",
  "uLight", "uLightColor", "uStrength", "uAmbient", "uFocus", "uWindow", "uKeep", "uShadow", "uPaper", "uGloss",
  "uTip", "uBook",
] as const;

const TABLE_DEPTH = -0.075;
const COVER_DEPTH = -0.06;
const COVER = [0.5, 0.14, 0.09] as const;
const LAYERS = 5;
export const BLANK: Print = { texture: null, area: [0, 0, 0, 0], crop: [0, 1], margins: [1, 1, 1, 1, 1, 1] };

export class BookRenderer {
  readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly at = {} as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;

  /** Falla si el equipo no puede dibujar con WebGL2. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" });
    if (!gl) throw new Error("WebGL2 no está disponible");
    this.gl = gl;
    this.program = link(gl);
    gl.useProgram(this.program);
    for (const name of NAMES) this.at[name] = gl.getUniformLocation(this.program, name);

    // Una tira de 32 tramos que sirve para todo: el sombreador le da su forma.
    const corners: number[] = [];
    const triangles: number[] = [];
    const row = SEGMENTS + 1;
    for (let edge = 0; edge < 2; edge++) for (let index = 0; index < row; index++) corners.push(index, edge);
    for (let index = 0; index < SEGMENTS; index++) {
      triangles.push(index, index + 1, index + row, index + 1, index + row + 1, index + row);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1i(this.at.uFront, 0);
    gl.uniform1i(this.at.uBack, 1);
    this.createGrain();
  }

  draw(scene: Scene) {
    const { gl, at, canvas } = this;
    const { look, pageHeight, leaf, sides, sheets } = scene;
    const width = Math.round(scene.width * scene.ratio);
    const height = Math.round(scene.height * scene.ratio);
    if (width === 0 || height === 0 || gl.isContextLost()) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.03, 0.03, 0.035, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const [left, right] = sides;
    const reserved = scene.reserved / scene.width;
    const framing = { viewRatio: (width * (1 - reserved)) / height, reserved, pageHeight, tilt: look.tilt, left, right };
    gl.uniformMatrix4fv(at.uCamera, false, camera({ ...framing, zoom: scene.zoom, pan: scene.pan }));

    const lamp = LAMPS[look.light];
    const angle = (look.angle * Math.PI) / 180;
    gl.uniform3f(at.uLight, Math.sin(angle) * 1.9, 1.05, lamp.height);
    gl.uniform3fv(at.uLightColor, lamp.color);
    gl.uniform1f(at.uAmbient, lamp.ambient);
    gl.uniform1f(at.uFocus, lamp.focus);
    gl.uniform1f(at.uWindow, lamp.window ? 1 : 0);
    gl.uniform1f(at.uKeep, look.light === "neutral" ? 1 : look.keepColor / 100);
    gl.uniform1f(at.uShadow, look.shadow / 100);
    gl.uniform1f(at.uPaper, look.paper / 100);
    gl.uniform1f(at.uGloss, look.gloss / 100);
    gl.uniform1f(at.uStrength, (look.strength / 100) * scene.glow);
    gl.uniform4f(at.uBook, (right - left) / 2, 0, (left + right) / 2 + 0.03, pageHeight / 2 + 0.03);

    const curve = look.curve / 100;
    const turning = leaf && turningSheet(leaf.turned, leaf.twist, curve);
    // Un lado sin páginas quietas solo tiene tapa bajo la hoja que lo cubre.
    const reach = turning ? leafReach(turning) : [0, 0];
    const covers = [scene.left ? 1 : (reach[0] ?? 0), scene.right ? 1 : (reach[1] ?? 0)] as const;
    const lift = leaf ? Math.sin(leaf.turned * Math.PI) : 0;
    const tip = (axis: 0 | 1) =>
      turning ? ((turning.top[SEGMENTS * 4 + axis] ?? 0) + (turning.bottom[SEGMENTS * 4 + axis] ?? 0)) / 2 : 0;
    gl.uniform3f(at.uTip, tip(0), tip(1), (lift * look.shadow) / 100);

    // De delante atrás: así la tarjeta gráfica descarta lo tapado sin calcularlo.
    if (leaf && turning) {
      this.surface(turning.bottom, turning.top, pageHeight, SURFACE.leaf, leaf.front ?? BLANK, leaf.back ?? BLANK);
    }
    const rest = sheet({ spine: 0.5 * curve });
    if (scene.right) this.surface(rest, rest, pageHeight, SURFACE.page, scene.right);
    if (scene.left) this.surface(mirrored(rest), mirrored(rest), pageHeight, SURFACE.page, scene.left, null, true);
    if (look.thickness) {
      for (let layer = 1; layer <= LAYERS; layer++) {
        const shade = layer * 0.03;
        const edges = sheets.map((amount, index) => {
          // Cada lado tiene más o menos canto según lo que queda por leer.
          const used = Math.min(Math.max(amount * LAYERS - (layer - 1), 0), 1);
          return (covers[index] ?? 0) * (used > 0 ? 1 + layer * 0.0035 * used : 0);
        }) as [number, number];
        this.side(-layer * 0.01, edges, pageHeight, [0.93 - shade, 0.9 - shade, 0.85 - shade]);
      }
      this.side(COVER_DEPTH, [covers[0] * 1.035, covers[1] * 1.035], pageHeight + 0.07, COVER);
    }
    this.both(sheet({ base: TABLE_DEPTH, width: 12 }), 12, SURFACE.table);
  }

  /** Plano liso a cada lado del lomo. */
  private side(
    base: number,
    [left, right]: readonly [number, number],
    height: number,
    color: readonly [number, number, number],
  ) {
    this.gl.uniform3fv(this.at.uSolid, color);
    if (right > 0) {
      const flat = sheet({ base, width: right });
      this.surface(flat, flat, height, SURFACE.solid);
    }
    if (left > 0) {
      const flat = mirrored(sheet({ base, width: left }));
      this.surface(flat, flat, height, SURFACE.solid);
    }
  }

  private both(profile: Profile, height: number, kind: number) {
    this.surface(profile, profile, height, kind);
    this.surface(mirrored(profile), mirrored(profile), height, kind);
  }

  private surface(
    bottom: Profile,
    top: Profile,
    height: number,
    kind: number,
    front: Print | null = null,
    back: Print | null = null,
    flipped = false,
  ) {
    const { gl, at } = this;
    gl.uniform4fv(at.uBottom, bottom);
    gl.uniform4fv(at.uTop, top);
    gl.uniform1f(at.uHeight, height);
    gl.uniform1i(at.uSurface, kind);
    gl.uniform1i(at.uFlipped, flipped ? 1 : 0);
    if (front) this.print(front, gl.TEXTURE0, at.uFrontArea, at.uFrontCrop, at.uFrontMargin);
    if (back) this.print(back, gl.TEXTURE1, at.uBackArea, at.uBackCrop, at.uBackMargin);
    gl.drawElements(gl.TRIANGLES, SEGMENTS * 6, gl.UNSIGNED_SHORT, 0);
  }

  private print(
    print: Print,
    unit: number,
    area: WebGLUniformLocation | null,
    crop: WebGLUniformLocation | null,
    margin: WebGLUniformLocation | null,
  ) {
    const { gl } = this;
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D, print.texture);
    gl.uniform4fv(area, print.texture ? print.area : BLANK.area);
    gl.uniform2fv(crop, print.crop);
    gl.uniform3fv(margin, print.margins);
  }

  private createGrain() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GRAIN_SIZE, GRAIN_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, grain());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(this.at.uGrain, 2);
  }

  /** Libera la memoria gráfica en el momento, sin esperar al recolector. */
  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("No se pudo preparar el dibujo");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "");
  return program;
}
