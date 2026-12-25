// Cuánto detalle cabe en este equipo mientras el libro se mueve. Quieto se dibuja siempre nítido.

/** Parte de la resolución con la que se dibuja, de más a menos. */
const LEVELS = [1, 0.75, 0.56] as const;
/** Más de esto entre dos dibujos ya se nota a saltos. */
const SMOOTH_MS = 20;
/** Con menos dibujos seguidos no se puede juzgar. */
const ENOUGH_FRAMES = 12;
/** Bajar el detalle debe servir de algo; si no, el freno está en otro sitio. */
const WORTH_IT = 0.9;

export class Detail {
  private level = 0;
  private before = Infinity;
  private settled = false;

  get scale(): number {
    return LEVELS[this.level] ?? 1;
  }

  /** Aprende de lo que ha tardado cada dibujo de un paso de hoja, en milisegundos. */
  learn(intervals: readonly number[]) {
    if (this.settled || intervals.length < ENOUGH_FRAMES) return;
    const usual = [...intervals].sort((a, b) => a - b)[Math.floor(intervals.length / 2)] ?? 0;
    if (usual <= SMOOTH_MS) return;
    if (usual > this.before * WORTH_IT) {
      // Una pantalla de 30 Hz, por ejemplo: menos detalle no la haría ir más deprisa.
      this.level = 0;
      this.settled = true;
      return;
    }
    this.before = usual;
    this.level = Math.min(this.level + 1, LEVELS.length - 1);
  }
}
