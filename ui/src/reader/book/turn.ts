// Paso de hoja: qué se ve, qué hoja se mueve y hasta dónde llega. No dibuja nada.
import { easeInOut } from "./geometry";

export interface Leaf {
  from: number;
  to: number;
  /** De 0 (sin girar) a 1 (girada del todo). */
  progress: number;
  /** De -1 a 1: borde por el que se tira de la hoja. */
  twist: number;
}

interface Motion {
  start: number;
  begin: number;
  end: 0 | 1;
  duration: number;
}

/** Tirando con el ratón, a partir de aquí la hoja termina de pasar al soltarla. */
const ENOUGH = 0.22;
const SHORTEST_MS = 160;
/** Borde del que tira una hoja que pasa sola. */
const USUAL_TWIST = 0.25;

export class PageTurn {
  leaf: Leaf | null = null;
  private motion: Motion | null = null;

  constructor(public shown: number) {}

  /** Muestra una posición sin movimiento. */
  jump(position: number) {
    this.shown = position;
    this.leaf = null;
    this.motion = null;
  }

  /** Posición en la que quedará al terminar. */
  get target(): number {
    return this.leaf && this.motion?.end !== 0 ? this.leaf.to : this.shown;
  }

  turnTo(position: number, now: number, duration: number) {
    if (this.held || position === this.target) return;
    if (this.leaf && position === this.leaf.from) return this.finish(0, now, duration);
    if (this.leaf && position === this.leaf.to) return this.finish(1, now, duration);
    // Pasando páginas deprisa, cada hoja acorta a la anterior.
    const hurried = this.leaf !== null;
    if (this.leaf) this.shown = this.target;
    this.leaf = { from: this.shown, to: position, progress: 0, twist: USUAL_TWIST };
    this.finish(1, now, hurried ? duration / 2 : duration);
  }

  /** La mano sujeta la hoja. */
  get held(): boolean {
    return this.leaf !== null && this.motion === null;
  }

  grab(to: number, twist: number) {
    if (this.leaf) this.jump(this.target);
    if (to === this.shown) return;
    this.leaf = { from: this.shown, to, progress: 0, twist };
  }

  drag(progress: number) {
    if (this.leaf && this.held) this.leaf.progress = Math.min(Math.max(progress, 0), 1);
  }

  /** Suelta la hoja. Devuelve la posición en la que va a quedar. */
  release(now: number, duration: number): number {
    if (this.leaf && this.held) this.finish(this.leaf.progress > ENOUGH ? 1 : 0, now, duration);
    return this.target;
  }

  private finish(end: 0 | 1, now: number, duration: number) {
    const begin = this.leaf?.progress ?? 0;
    this.motion = { start: now, begin, end, duration: Math.max(duration * Math.abs(end - begin), SHORTEST_MS) };
  }

  /** Avanza hasta este instante. Devuelve si hay que seguir dibujando. */
  update(now: number): boolean {
    const { leaf, motion } = this;
    if (!leaf || !motion) return false;
    const part = Math.min(Math.max((now - motion.start) / motion.duration, 0), 1);
    leaf.progress = motion.begin + (motion.end - motion.begin) * easeInOut(part);
    if (part < 1) return true;
    this.jump(motion.end === 1 ? leaf.to : leaf.from);
    return false;
  }
}
