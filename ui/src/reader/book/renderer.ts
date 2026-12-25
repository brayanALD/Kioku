// Dibuja el libro con WebGL2. No sabe de cómics, de React ni de tiempo.
import { camera, leafReach, mirrored, SEGMENTS, sheet, turningSheet, type Profile } from "./geometry";
import { grain, GRAIN_SIZE } from "./grain";
import { TABLES, type BookLook, type Glow, type Light, type Table } from "./look";
import type { Area } from "./pages";
import { FRAGMENT, PATTERN, SURFACE, TABLE_FRAGMENT, TABLE_VERTEX, VERTEX } from "./shaders";

/** Rojo, verde y azul, de 0 a 1. */
export type Color = readonly [number, number, number];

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
  /** Lo que hay detrás de cada página quieta: se adivina al trasluz. */
  behind: readonly [left: Print | null, right: Print | null];
  /** Cuánto libro hay a cada lado, de 0 a 1: decide dónde queda centrado. */
  sides: readonly [left: number, right: number];
  /** Parte de las hojas que hay a cada lado, de 0 a 1. */
  sheets: readonly [left: number, right: number];
  look: BookLook;
  glow: Glow;
  cover: Color;
  /** Páginas del cómic: deciden lo grueso que es. */
  pageCount: number;
}

interface Lamp {
  /** Dónde está respecto al centro del libro, con la dirección hacia un lado. */
  place: (side: number) => readonly [x: number, y: number, z: number];
  /** Color cerca de la luz, lejos de ella y en la sombra. */
  near: Color;
  far: Color;
  shade: Color;
  /** Luz que llega a todas partes. */
  ambient: number;
  /** Cuánto se apaga con la distancia, y a qué distancia vale 1. */
  focus: number;
  reach: number;
  /** Cuánto más fuerte da en la mesa: la página nunca pasa de su brillo. */
  gain: number;
  pattern: number;
  /** Brillo de la página: de noche, una hoja blanca del todo deslumbra. */
  exposure: number;
}

/** `side` va de -1 a 1. Los valores salen de compararlas juntas en la misma mesa. */
const LAMPS: Record<Light, Lamp> = {
  neutral: {
    place: (side) => [side * 1.9, 1.05, 2.6],
    near: [1, 1, 1], far: [1, 1, 1], shade: [1, 1, 1],
    ambient: 0.42, focus: 0, reach: 1, gain: 1, pattern: PATTERN.none, exposure: 1,
  },
  day: {
    place: (side) => [side * 2.6, 1.7, 2.7],
    near: [1.24, 1.08, 0.8], far: [1.24, 1.08, 0.8], shade: [0.72, 0.88, 1.12],
    ambient: 0.32, focus: 0, reach: 1, gain: 2.5, pattern: PATTERN.panes, exposure: 1.05,
  },
  night: {
    place: (side) => [side * 2.6, 1.8, 2.3],
    near: [0.6, 0.8, 1.26], far: [0.6, 0.8, 1.26], shade: [0.38, 0.5, 0.95],
    ambient: 0.2, focus: 0, reach: 1, gain: 1.35, pattern: PATTERN.blinds, exposure: 0.8,
  },
  lamp: {
    place: (side) => [side * 1.5, 1, 1.9],
    near: [1.1, 0.98, 0.8], far: [1.08, 0.93, 0.72], shade: [0.8, 0.66, 0.56],
    ambient: 0.12, focus: 0.2, reach: 1.6, gain: 1.7, pattern: PATTERN.pool, exposure: 1.02,
  },
  oil: {
    place: (side) => [side * 2.1, 0.8, 1.1],
    near: [1.22, 0.94, 0.4], far: [1.12, 0.7, 0.24], shade: [0.8, 0.56, 0.24],
    ambient: 0.13, focus: 0.8, reach: 1.75, gain: 1.4, pattern: PATTERN.glass, exposure: 0.98,
  },
  candle: {
    place: (side) => [side * 2, 1, 0.8],
    near: [1.26, 0.78, 0.38], far: [1, 0.36, 0.13], shade: [0.5, 0.26, 0.2],
    ambient: 0.07, focus: 1.4, reach: 1.5, gain: 1.1, pattern: PATTERN.none, exposure: 0.98,
  },
  fire: {
    // Está en el suelo, a un lado y más cerca de quien lee.
    place: (side) => [Math.sign(side || -1) * (1.7 + Math.abs(side)), -0.7, 0.75],
    near: [1.36, 0.64, 0.22], far: [1, 0.26, 0.07], shade: [0.52, 0.22, 0.15],
    ambient: 0.12, focus: 0.95, reach: 2, gain: 1.3, pattern: PATTERN.none, exposure: 0.92,
  },
};

const NAMES = [
  "uCamera", "uTop", "uBottom", "uHeight", "uSurface", "uSolid",
  "uFront", "uBack", "uFrontArea", "uBackArea", "uFrontCrop", "uBackCrop", "uFrontMargin", "uBackMargin", "uFlipped",
  "uGrain", "uTable", "uLight", "uNear", "uFar", "uShade", "uStrength", "uAmbient", "uFocus", "uReach", "uGain", "uKeep",
  "uShadow", "uPaper", "uGloss", "uThrough", "uPolish", "uTime", "uPattern", "uTip", "uBook", "uThick",
] as const;

/** Capas que forman el canto de las hojas, y cuánto asoma cada una. */
const LAYERS = 9;
const LAYER_WIDTH = 0.0032;
/** Lo que sobresale la tapa por fuera, y arriba y abajo. */
const COVER_EDGE = 0.045;
const SPINE = 0.045;
const BOARD = 0.014;
/** Lado de la textura de la mesa. El alto es la mitad. */
const TABLE_SIZE = 2048;

export const BLANK: Print = { texture: null, area: [0, 0, 0, 0], crop: [0, 1], margins: [1, 1, 1, 1, 1, 1] };

export class BookRenderer {
  readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly at = {} as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  private table: { kind: Table; texture: WebGLTexture } | null = null;

  /** Avisa cuando se puede dibujar. */
  readonly ready: Promise<void>;
  private isReady = false;

  /** Falla si el equipo no puede dibujar con WebGL2. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" });
    if (!gl) throw new Error("WebGL2 no está disponible");
    this.gl = gl;
    this.program = start(gl, VERTEX, FRAGMENT);
    this.ready = finished(gl, this.program).then(() => {
      if (gl.isContextLost()) return;
      this.prepare();
      this.isReady = true;
    });
  }

  private prepare() {
    const { gl } = this;
    check(gl, this.program);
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
    gl.uniform1i(this.at.uTable, 3);
    this.createGrain();
  }

  /** Devuelve si se ha dibujado: al empezar, el sombreador puede no estar listo. */
  draw(scene: Scene): boolean {
    const { gl, at, canvas } = this;
    const { look, pageHeight, leaf, sides, sheets, glow } = scene;
    const width = Math.round(scene.width * scene.ratio);
    const height = Math.round(scene.height * scene.ratio);
    if (!this.isReady || width === 0 || height === 0 || gl.isContextLost()) return false;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (this.table?.kind !== look.table) this.setTable(look.table);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const [left, right] = sides;
    const reserved = scene.reserved / scene.width;
    const framing = { viewRatio: (width * (1 - reserved)) / height, reserved, pageHeight, tilt: look.tilt, left, right };
    gl.uniformMatrix4fv(at.uCamera, false, camera({ ...framing, zoom: scene.zoom, pan: scene.pan }));

    const lamp = LAMPS[look.light];
    const neutral = look.light === "neutral";
    const [x, y, z] = lamp.place(Math.sin((look.angle * Math.PI) / 180));
    gl.uniform3f(at.uLight, x + glow.shift[0], y + glow.shift[1], z);
    gl.uniform3fv(at.uNear, lamp.near);
    gl.uniform3fv(at.uFar, lamp.far);
    gl.uniform3fv(at.uShade, lamp.shade);
    gl.uniform1f(at.uAmbient, lamp.ambient);
    gl.uniform1f(at.uFocus, lamp.focus);
    gl.uniform1f(at.uReach, lamp.reach);
    gl.uniform1f(at.uGain, lamp.gain);
    gl.uniform1i(at.uPattern, lamp.pattern);
    gl.uniform1f(at.uTime, glow.time % 1000);
    gl.uniform1f(at.uKeep, neutral ? 1 : look.keepColor / 100);
    gl.uniform1f(at.uShadow, look.shadow / 100);
    gl.uniform1f(at.uPaper, look.paper / 100);
    gl.uniform1f(at.uGloss, look.gloss / 100);
    gl.uniform1f(at.uPolish, neutral ? 0.12 : 0.5);
    gl.uniform1f(at.uStrength, (look.strength / 100) * lamp.exposure * glow.strength);

    // Un tomo de 400 páginas abulta más que un número de 24.
    const block = Math.min(0.022 + scene.pageCount * 0.00028, 0.12);
    const thick = look.thickness ? block + BOARD : 0.012;
    const edge = look.thickness ? COVER_EDGE : 0;
    // Un lado sin tapa enseña el lomo.
    const board = (own: number, other: number) => (own > 0 ? own * (1 + edge) : other > 0 && edge > 0 ? SPINE : 0);
    const halfHeight = pageHeight / 2 + edge * 0.8;

    const curve = look.curve / 100;
    const turning = leaf && turningSheet(leaf.turned, leaf.twist, curve);
    // Un lado sin páginas quietas solo tiene tapa bajo la hoja que lo cubre.
    const reach = turning ? leafReach(turning) : [0, 0];
    const covers = [scene.left ? 1 : (reach[0] ?? 0), scene.right ? 1 : (reach[1] ?? 0)] as const;
    const boards = [board(covers[0], covers[1]), board(covers[1], covers[0])] as const;
    gl.uniform4f(at.uBook, (boards[1] - boards[0]) / 2, 0, (boards[0] + boards[1]) / 2, halfHeight);
    gl.uniform1f(at.uThick, thick);
    const lift = leaf ? Math.sin(leaf.turned * Math.PI) : 0;
    const tip = (axis: 0 | 1) =>
      turning ? ((turning.top[SEGMENTS * 4 + axis] ?? 0) + (turning.bottom[SEGMENTS * 4 + axis] ?? 0)) / 2 : 0;
    gl.uniform3f(at.uTip, tip(0), tip(1), (lift * look.shadow) / 100);

    // De delante atrás: así la tarjeta gráfica descarta lo tapado sin calcularlo.
    if (leaf && turning) {
      this.surface(turning.bottom, turning.top, pageHeight, SURFACE.leaf, leaf.front ?? BLANK, leaf.back ?? BLANK);
    }
    // La hoja sube desde el lomo y cae despacio hacia fuera, como en un libro de verdad.
    const rest = sheet({ spine: 0.52 * curve, bend: -0.05 * curve });
    const through = neutral ? 0 : look.through / 100;
    const page = (print: Print, behind: Print | null, flipped: boolean) => {
      gl.uniform1f(at.uThrough, behind?.texture ? through : 0);
      const profile = flipped ? mirrored(rest) : rest;
      this.surface(profile, profile, pageHeight, SURFACE.page, print, behind ?? BLANK, flipped);
    };
    if (scene.right) page(scene.right, scene.behind[1], false);
    if (scene.left) page(scene.left, scene.behind[0], true);
    if (look.thickness) {
      for (let layer = 1; layer <= LAYERS; layer++) {
        // Hojas algo más claras y más oscuras, alternadas: se ve que son muchas.
        const shade = layer * 0.018 + (layer % 2) * 0.05;
        const edges = sheets.map((amount, index) => {
          // Cada lado tiene más o menos canto según lo que queda por leer.
          const used = Math.min(Math.max(amount * LAYERS - (layer - 1), 0), 1);
          return (covers[index] ?? 0) * (used > 0 ? 1 + layer * LAYER_WIDTH * used : 0);
        }) as [number, number];
        this.side((-layer / LAYERS) * block, edges, pageHeight, SURFACE.edge, [0.93 - shade, 0.9 - shade, 0.84 - shade]);
      }
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      this.side(-block - BOARD * 0.3, boards, halfHeight * 2, SURFACE.cover, scene.cover);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }
    const table = sheet({ base: -thick, width: 12 });
    this.surface(table, table, 12, SURFACE.table);
    this.surface(mirrored(table), mirrored(table), 12, SURFACE.table);
    return true;
  }

  /** Dibuja el material de la mesa en una textura. Tarda unos milisegundos y se hace una vez. */
  private setTable(kind: Table) {
    const { gl } = this;
    const texture = gl.createTexture();
    const target = gl.createFramebuffer();
    const painter = start(gl, TABLE_VERTEX, TABLE_FRAGMENT);
    check(gl, painter);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, TABLE_SIZE, TABLE_SIZE / 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, TABLE_SIZE, TABLE_SIZE / 2);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(painter);
    gl.uniform1i(gl.getUniformLocation(painter, "uKind"), TABLES.indexOf(kind));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteProgram(painter);
    gl.useProgram(this.program);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // En espejo no se ve dónde se repite.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    if (this.table) gl.deleteTexture(this.table.texture);
    this.table = { kind, texture };
  }

  /** Plano liso a cada lado del lomo. */
  private side(
    base: number,
    [left, right]: readonly [number, number],
    height: number,
    kind: number,
    color: Color,
  ) {
    this.gl.uniform3fv(this.at.uSolid, color);
    if (right > 0) {
      const flat = sheet({ base, width: right });
      this.surface(flat, flat, height, kind);
    }
    if (left > 0) {
      const flat = mirrored(sheet({ base, width: left }));
      this.surface(flat, flat, height, kind);
    }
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

/** Empieza a preparar un sombreador. La primera vez tarda un cuarto de segundo. */
function start(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("No se pudo preparar el dibujo");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

/** Espera a que termine sin parar la ventana: preguntar por el resultado antes la bloquearía. */
async function finished(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

function check(gl: WebGL2RenderingContext, program: WebGLProgram) {
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  const reasons = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)) ?? [];
  throw new Error([gl.getProgramInfoLog(program), ...reasons].join(" "));
}
