// Une páginas, movimiento y dibujo. Solo trabaja cuando algo cambia.
import { imageArea, pagesOf, type Face, type Opening } from "./pages";
import { flame, type BookLook } from "./look";
import { BLANK, BookRenderer, type Print } from "./renderer";
import type { LoadPage } from "../../pageImages";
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
}

export interface BookEvents {
  /** Las páginas que tocan ya se ven, o aún se esperan. */
  onReady: (ready: boolean) => void;
  onError: (page: number) => void;
}

/** Espera antes de rehacer las páginas al cambiar el zoom o la ventana. */
const REFINE_MS = 180;
/** La llama se dibuja a unos 30 fps y se queda quieta tras un rato sin actividad. */
const FLAME_MS = 33;
const FLAME_REST_MS = 45_000;
/** Vistas que conviene tener listas, por orden. */
const AHEAD = [0, 1, -1, 2] as const;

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
  private readonly observer: ResizeObserver;

  /** Falla si el equipo no puede dibujar con WebGL2. */
  constructor(
    private readonly host: HTMLElement,
    /** Parte de `host` que no tapa el panel. */
    private readonly view: HTMLElement,
    private readonly loadPage: LoadPage,
    state: BookState,
    private readonly events: BookEvents,
  ) {
    this.renderer = new BookRenderer(this.canvas);
    this.textures = this.createTextures();
    this.state = state;
    this.turn = new PageTurn(state.position);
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
    if (rearranged) this.turn.jump(Math.min(state.position, state.openings.length - 1));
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
    const slept = performance.now() - this.lastActivity > FLAME_REST_MS;
    this.lastActivity = performance.now();
    if (slept) this.request();
  }

  /** Coge la hoja que lleva a una posición. Devuelve si había hoja que coger. */
  grab(position: number, twist: number): boolean {
    if (!this.state.openings[position] || !this.isSettled(position)) return false;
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

  dispose() {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.refining);
    window.clearTimeout(this.flaming);
    this.textures.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  private createTextures() {
    return new PageTextures(this.renderer.gl, this.loadPage, (page, failed) => {
      if (failed) this.events.onError(page);
      this.advance();
      this.request();
    });
  }

  private restart() {
    this.renderer = new BookRenderer(this.canvas);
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

  /** Pasa a la posición pedida en cuanto sus páginas están listas. */
  private advance() {
    const { position, animated, look } = this.state;
    const settled = this.isSettled(position);
    if (settled && position !== this.turn.target && !this.turn.held) {
      this.textures.upload(this.pagesAt(position));
      if (animated) this.turn.turnTo(position, performance.now(), look.duration);
      else this.turn.jump(position);
    }
    if (settled !== this.ready) {
      this.ready = settled;
      this.events.onReady(settled);
    }
  }

  /** Pide las páginas de esta vista y sus vecinas; también las de la hoja en marcha. */
  private order() {
    const { openings, position, look } = this.state;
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
    for (const step of AHEAD) {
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

    const burning = state.lively && state.look.light === "candle" && state.look.flicker;
    this.renderer.draw({
      width: host.clientWidth,
      height: host.clientHeight,
      reserved: host.clientWidth - this.view.clientWidth,
      // En movimiento basta menos detalle; al parar se dibuja nítido.
      ratio: leaf ? Math.min(1, window.devicePixelRatio) : window.devicePixelRatio,
      pageHeight: state.pageHeight,
      zoom: state.zoom,
      pan: this.pan,
      left: this.print(low.left),
      right: this.print(high.right),
      leaf: leaf && { front: this.print(low.right), back: this.print(high.left), turned, twist: leaf.twist },
      sides: [blend(has(low.left), has(high.left)), blend(has(low.right), has(high.right))],
      sheets: state.rightToLeft ? [1 - done, done] : [done, 1 - done],
      look: state.look,
      glow: burning ? flame(now) : 1,
    });
    if (moving || more) this.request();
    else if (burning && now - this.lastActivity < FLAME_REST_MS) {
      window.clearTimeout(this.flaming);
      this.flaming = window.setTimeout(() => this.request(), FLAME_MS);
    }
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
