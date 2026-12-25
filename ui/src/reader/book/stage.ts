// Une páginas, movimiento y dibujo. Solo trabaja cuando algo cambia.
import type { Rect } from "../../flight";
import type { LoadPage } from "../../pageImages";
import { Detail } from "./detail";
import { camera, project } from "./geometry";
import { ALIVE, glowAt, STILL, type BookLook } from "./look";
import { imageArea, pagesOf, type Face, type Opening } from "./pages";
import { BLANK, BookRenderer, type Color, type Print } from "./renderer";
import { MAX_PAGES, PageTextures, type Wanted } from "./textures";
import { PageTurn } from "./turn";

/** Lo que la interfaz quiere ver. */
export interface BookState {
  openings: readonly Opening[];
  position: number;
  pageHeight: number;
  rightToLeft: boolean;
  look: BookLook;
  /** Al pasar página, la hoja gira. */
  animated: boolean;
  /** Se permiten animaciones que no dependen de pasar página. */
  lively: boolean;
  zoom: number;
  cover: Color;
}

export interface BookEvents {
  /** Las páginas que tocan ya se ven, o aún se esperan. */
  onReady: (ready: boolean) => void;
  onError: (page: number) => void;
  /** Este equipo no puede dibujar el libro. */
  onUnavailable: () => void;
}

/** Cerrado por su portada, abriéndose, abierto o camino de cerrarse. */
type Phase = "shut" | "opening" | "open" | "closing";

/** Espera antes de rehacer las páginas al cambiar el zoom o la ventana. */
const REFINE_MS = 180;
/** Una luz viva se queda quieta tras un rato sin actividad. */
const LIGHT_REST_MS = 45_000;
/** Al salir, nadie espera más que esto por una portada que no llega. */
const CLOSING_MS = 600;
/** Dos dibujos más separados que esto no son seguidos: hubo una pausa entre ellos. */
const PAUSE_MS = 250;
/** Vistas que conviene tener listas, por orden. */
const AHEAD = [0, 1, -1, 2] as const;

/** Lo aprendido vale para todos los cómics que se abran. */
const detail = new Detail();

export class BookStage {
  private readonly canvas = document.createElement("canvas");
  private renderer: BookRenderer;
  private textures: PageTextures;
  private readonly turn: PageTurn;
  private state: BookState;
  private frame = 0;
  private refining = 0;
  private flaming = 0;
  private lastActivity = performance.now();
  private pan: readonly [number, number] = [0, 0];
  private ready: boolean | null = null;
  private phase: Phase;
  /** A quién avisar cuando el libro empiece a abrirse o termine de cerrarse. */
  private told: ((closed: boolean) => void) | null = null;
  private givingUp = 0;
  /** Lo que tarda cada dibujo de la hoja en marcha. */
  private readonly intervals: number[] = [];
  private lastDrawn = 0;
  private readonly observer: ResizeObserver;

  /** Falla si el equipo no puede dibujar con WebGL2. */
  constructor(
    private readonly host: HTMLElement,
    /** Parte de `host` que no tapa el panel. */
    private readonly view: HTMLElement,
    private readonly loadPage: LoadPage,
    state: BookState,
    private readonly events: BookEvents,
    /** Empieza cerrado, a la espera de `open`. */
    closed = false,
  ) {
    this.renderer = this.createRenderer();
    this.textures = this.createTextures();
    this.state = state;
    this.phase = closed ? "shut" : "open";
    this.turn = new PageTurn(closed ? 0 : state.position);
    host.append(this.canvas);
    this.observer = new ResizeObserver(() => {
      this.refine();
      this.request();
    });
    this.observer.observe(host);
    this.observer.observe(view);
    // El sistema puede quitar la tarjeta gráfica, por ejemplo al suspender el equipo.
    this.canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    this.canvas.addEventListener("webglcontextrestored", () => this.restart());
    this.order();
  }

  update(state: BookState) {
    const rearranged = state.openings !== this.state.openings;
    this.state = state;
    this.lastActivity = performance.now();
    // Otra forma de emparejar no es pasar página.
    if (rearranged && this.phase !== "closing") {
      this.turn.jump(this.phase === "open" ? Math.min(state.position, state.openings.length - 1) : 0);
    }
    this.order();
    this.advance();
    this.refine();
    this.request();
  }

  /** Desplazamiento de un libro ampliado, en mitades de pantalla. */
  moveTo(x: number, y: number) {
    this.pan = [x, y];
    this.request();
  }

  /** Alguien está leyendo: la llama sigue viva. */
  wake() {
    const slept = performance.now() - this.lastActivity > LIGHT_REST_MS;
    this.lastActivity = performance.now();
    if (slept) this.request();
  }

  /** Coge la hoja que lleva a una posición. Devuelve si había hoja que coger. */
  grab(position: number, twist: number): boolean {
    if (this.phase !== "open" || !this.state.openings[position] || !this.isSettled(position)) return false;
    this.textures.upload(this.pagesAt(position));
    this.turn.grab(position, twist);
    this.request();
    return this.turn.held;
  }

  drag(progress: number) {
    this.turn.drag(progress);
    this.request();
  }

  /** Suelta la hoja y devuelve la posición en la que quedará. */
  release(): number {
    const target = this.turn.release(performance.now(), this.state.look.duration);
    this.request();
    return target;
  }

  /** Abre el libro por su página en cuanto se pueda ver. `drawn` avisa de que la tapa ya está dibujada. */
  open(drawn: () => void) {
    if (this.phase !== "shut") return drawn();
    this.phase = "opening";
    this.told = drawn;
    this.request();
  }

  /** Cierra el libro y avisa al terminar. `closed` es falso si no llegó a cerrarse. */
  close(done: (closed: boolean) => void) {
    this.phase = "closing";
    this.told = done;
    this.givingUp = window.setTimeout(() => this.skip(), CLOSING_MS);
    this.order();
    this.advance();
    this.request();
  }

  /** Quien lee no quiere esperar: termina de abrir o de cerrar sin movimiento. */
  skip() {
    if (this.phase === "open") return;
    if (this.phase !== "closing") {
      this.phase = "open";
      this.turn.jump(this.state.position);
    }
    this.tell();
    this.advance();
    this.request();
  }

  /** El cómic empieza por una tapa: se puede ver cerrado. */
  get closes(): boolean {
    const first = this.state.openings[0];
    return !!first && !first.left !== !first.right;
  }

  /** Lugar que ocupa el libro cerrado, para que la portada viaje hasta él. */
  closedRect(): Rect {
    const { host, state } = this;
    const [width, height] = [this.view.clientWidth, host.clientHeight];
    const box = host.getBoundingClientRect();
    const [left, right] = state.rightToLeft ? [1, 0] : [0, 1];
    const matrix = camera({ viewRatio: width / height, pageHeight: state.pageHeight, tilt: state.look.tilt, left, right });
    const corners = [-1, 1].map((side) => project(matrix, [side < 0 ? -left : right, (side * state.pageHeight) / 2, 0.04]));
    const [[x0 = 0, y0 = 0] = [], [x1 = 0, y1 = 0] = []] = corners;
    return {
      x: box.left + ((x0 + 1) / 2) * width,
      y: box.top + ((1 - y1) / 2) * height,
      width: ((x1 - x0) / 2) * width,
      height: ((y1 - y0) / 2) * height,
    };
  }

  dispose() {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.refining);
    window.clearTimeout(this.flaming);
    window.clearTimeout(this.givingUp);
    this.textures.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  private createRenderer() {
    const renderer = new BookRenderer(this.canvas);
    renderer.ready.then(
      () => this.request(),
      (reason) => {
        console.warn("No se puede dibujar el libro:", reason);
        this.events.onUnavailable();
      },
    );
    return renderer;
  }

  private createTextures() {
    return new PageTextures(this.renderer.gl, this.loadPage, (page, failed) => {
      if (failed) this.events.onError(page);
      this.advance();
      this.request();
    });
  }

  private restart() {
    this.renderer = this.createRenderer();
    this.textures = this.createTextures();
    this.order();
    this.request();
  }

  private pagesAt(position: number) {
    return pagesOf(this.state.openings[position]);
  }

  private isSettled(position: number) {
    return this.pagesAt(position).every((page) => this.textures.isSettled(page));
  }

  private tell() {
    window.clearTimeout(this.givingUp);
    const { told } = this;
    this.told = null;
    const closed = this.turn.shown === 0 && !this.turn.leaf;
    // Quien escucha puede quitar el libro: mejor cuando termine este dibujo.
    if (told) window.setTimeout(() => told(closed));
  }

  /** Posición a la que hay que ir. */
  private get wanted(): number {
    return this.phase === "closing" ? 0 : this.state.position;
  }

  /** Pasa a la posición pedida en cuanto sus páginas están listas. */
  private advance() {
    const { look } = this.state;
    const position = this.wanted;
    const settled = this.isSettled(position);
    if (settled && position !== this.turn.target && !this.turn.held && (this.phase === "open" || this.phase === "closing")) {
      window.clearTimeout(this.givingUp);
      this.textures.upload(this.pagesAt(position));
      if (this.state.animated || this.phase === "closing") this.turn.turnTo(position, performance.now(), look.duration);
      else this.turn.jump(position);
    }
    if (settled !== this.ready) {
      this.ready = settled;
      this.events.onReady(settled);
    }
  }

  /** Avisa cuando la tapa ya está dibujada, y empieza a abrirse en cuanto están sus páginas. */
  private begin(now: number) {
    const { position, look } = this.state;
    if (!this.isSettled(this.turn.shown)) return;
    this.tell();
    if (!this.isSettled(position)) return;
    this.phase = "open";
    this.textures.upload(this.pagesAt(position));
    this.turn.turnTo(position, now, look.duration);
    this.request();
  }

  /** Pide las páginas de esta vista y sus vecinas; también las de la hoja en marcha. */
  private order() {
    const { openings, look } = this.state;
    const position = this.wanted;
    const height = this.host.clientHeight * window.devicePixelRatio;
    if (height === 0) return;
    // Al inclinar el libro, su borde cercano se ve algo mayor.
    const nearby = 1 + look.tilt / 200;
    const wanted = new Map<number, Wanted>();
    const add = (index: number, urgent: boolean, zoom: number) => {
      for (const page of pagesOf(openings[index])) {
        if (!wanted.has(page)) wanted.set(page, { page, urgent, height: height * nearby * Math.max(zoom, 1) });
      }
    };
    // La tapa va antes: en un archivo que se lee de corrido, volver a ella saldría caro.
    if (this.phase === "shut" || this.phase === "opening") add(0, true, 1);
    for (const step of this.phase === "closing" ? AHEAD.slice(0, 1) : AHEAD) {
      add(position + step, step === 0, step === 0 ? this.state.zoom : 1);
      // La hoja que gira necesita las dos posiciones entre las que se mueve.
      if (step === 0) for (const index of [this.turn.shown, this.turn.leaf?.to ?? position]) add(index, true, 1);
    }
    this.textures.want([...wanted.values()].slice(0, MAX_PAGES));
  }

  private refine() {
    window.clearTimeout(this.refining);
    this.refining = window.setTimeout(() => this.order(), REFINE_MS);
  }

  private request() {
    this.frame ||= requestAnimationFrame((now) => {
      this.frame = 0;
      this.render(now);
    });
  }

  private render(now: number) {
    const { state, turn, host } = this;
    const wasMoving = turn.leaf !== null;
    const moving = turn.update(now);
    if (wasMoving && !turn.leaf) this.order();
    if (moving && now - this.lastDrawn < PAUSE_MS) this.intervals.push(now - this.lastDrawn);
    else if (!moving) detail.learn(this.intervals.splice(0));
    this.lastDrawn = now;
    if (this.phase === "closing" && turn.shown === 0 && !turn.leaf) this.tell();
    // Quieto se envían las páginas que falten, de una en una y con otro dibujado después.
    const visible = [...this.pagesAt(turn.shown), ...(turn.leaf ? this.pagesAt(turn.leaf.to) : [])];
    this.textures.upload(visible.filter((page) => !this.textures.get(page)));
    const more = !turn.leaf && this.textures.upload();

    const { leaf, shown } = turn;
    const here = state.openings[shown];
    if (!here) return;
    const there = leaf ? state.openings[leaf.to] : undefined;
    // `low` es lo que se ve con la hoja a la derecha; `high`, con la hoja a la izquierda.
    const forward = !!leaf && leaf.to > leaf.from !== state.rightToLeft;
    const [low, high] = there ? (forward ? [here, there] : [there, here]) : [here, here];
    const turned = leaf ? (forward ? leaf.progress : 1 - leaf.progress) : 0;
    const blend = (from: number, to: number) => from + (to - from) * (leaf ? turned : 0);
    const has = (face: Face | null) => (face ? 1 : 0);
    const read = (position: number) => (state.openings.length > 1 ? position / (state.openings.length - 1) : 0.5);
    const done = leaf ? read(leaf.from) + (read(leaf.to) - read(leaf.from)) * leaf.progress : read(shown);

    const pace = state.lively && state.look.flicker ? ALIVE[state.look.light] : undefined;
    // Detrás de una página quieta está la que se verá al pasar la hoja.
    const step = state.rightToLeft ? -1 : 1;
    const behind = leaf
      ? ([null, null] as const)
      : ([
          this.behind(state.openings[shown - step]?.right),
          this.behind(state.openings[shown + step]?.left),
        ] as const);
    const drawn = this.renderer.draw({
      width: host.clientWidth,
      height: host.clientHeight,
      reserved: host.clientWidth - this.view.clientWidth,
      // En movimiento basta menos detalle; al parar se dibuja nítido.
      ratio: leaf ? Math.min(1, window.devicePixelRatio) * detail.scale : window.devicePixelRatio,
      pageHeight: state.pageHeight,
      zoom: state.zoom,
      pan: this.pan,
      left: this.print(low.left),
      right: this.print(high.right),
      leaf: leaf && { front: this.print(low.right), back: this.print(high.left), turned, twist: leaf.twist },
      sides: [blend(has(low.left), has(high.left)), blend(has(low.right), has(high.right))],
      sheets: state.rightToLeft ? [1 - done, done] : [done, 1 - done],
      look: state.look,
      behind,
      glow: pace ? glowAt(state.look.light, now) : STILL,
      cover: state.cover,
      pageCount: state.openings.length * 2,
    });
    if (drawn && this.phase === "opening") this.begin(now);
    if (moving || more) this.request();
    else if (pace && now - this.lastActivity < LIGHT_REST_MS) {
      window.clearTimeout(this.flaming);
      this.flaming = window.setTimeout(() => this.request(), pace);
    }
  }

  /** Solo si ya está cargada: no merece la pena esperar por ella. */
  private behind(face: Face | null | undefined): Print | null {
    return face && face.page !== null && this.textures.get(face.page) ? this.print(face) : null;
  }

  private print(face: Face | null): Print | null {
    if (!face) return null;
    const image = face.page === null ? null : this.textures.get(face.page);
    if (!image) return BLANK;
    const crop = { whole: [0, 1], left: [0, 0.5], right: [0.5, 0.5] } as const;
    const { texture, size, edges } = image;
    const area = imageArea(size, face.part, this.state.pageHeight);
    const margins = area[0] > 0 ? edges.sides : edges.topAndBottom;
    return { texture, area, crop: crop[face.part], margins };
  }
}
