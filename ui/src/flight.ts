// La portada viaja entre la biblioteca y el libro. Va fuera de React: así se mueve sin tirones
// aunque la ventana esté ocupada preparando lo demás.

/** Zona de la ventana, en píxeles. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Flight {
  /** Termina también si se salta. */
  landed: Promise<void>;
  /** Llega de golpe. */
  skip: () => void;
  /** Quita la portada que viajaba y devuelve a su sitio la de la biblioteca. */
  remove: () => void;
}

const FLIGHT_MS = 420;
/** Lado de la imagen antes de estirarla: transformar no obliga a volver a colocar nada. */
const SIDE = 100;

export const rectOf = (element: Element): Rect => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};

/** Su centro no queda fuera de la ventana ni de la parte visible de su lista. */
function isInSight(element: HTMLElement): boolean {
  const { x, y, width, height } = rectOf(element);
  const [across, down] = [x + width / 2, y + height / 2];
  if (width === 0 || across < 0 || down < 0 || across > window.innerWidth || down > window.innerHeight) return false;
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    if (overflowX === "visible" && overflowY === "visible") continue;
    const box = rectOf(parent);
    // Los botones y las tarjetas también recortan, pero contienen la portada.
    if (across < box.x || down < box.y || across > box.x + box.width || down > box.y + box.height) return false;
  }
  return true;
}

/** Portada de un cómic que se ve ahora mismo: la que se acaba de pulsar o, si no, la mayor. */
export function coverInSight(comicId: number): HTMLElement | null {
  const pressed = document.activeElement;
  const found = [...document.querySelectorAll<HTMLElement>(`[data-cover="${comicId}"]`)].filter(isInSight);
  const own = found.find((element) => pressed !== document.body && pressed?.contains(element));
  return own ?? found.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0] ?? null;
}

/** Espera a que la biblioteca vuelva a mostrar un cómic. `null` si no aparece enseguida. */
export async function coverAppears(comicId: number): Promise<HTMLElement | null> {
  for (let frame = 0; frame < 30; frame++) {
    await new Promise(requestAnimationFrame);
    const cover = coverInSight(comicId);
    if (cover) return cover;
  }
  return null;
}

/** `home` es la portada de la biblioteca: deja su hueco mientras tanto. */
export function fly(src: string, from: Rect, to: Rect, home: HTMLElement | null): Flight {
  const image = document.createElement("img");
  image.className = "flight";
  image.src = src;
  image.alt = "";
  document.body.append(image);
  home?.setAttribute("data-taken", "");
  const place = ({ x, y, width, height }: Rect) => `translate(${x}px, ${y}px) scale(${width / SIDE}, ${height / SIDE})`;
  const animation = image.animate([{ transform: place(from) }, { transform: place(to) }], {
    duration: FLIGHT_MS,
    easing: "cubic-bezier(.3,.05,.2,1)",
    fill: "both",
  });
  return {
    landed: animation.finished.then(() => undefined, () => undefined),
    skip: () => animation.finish(),
    remove() {
      image.remove();
      home?.removeAttribute("data-taken");
    },
  };
}

/** Quien toca algo no quiere esperar. Ese gesto solo salta la animación. Devuelve cómo dejar de escuchar. */
export function onImpatience(skip: () => void): () => void {
  const listener = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    skip();
  };
  const kinds = ["keydown", "pointerdown", "wheel"] as const;
  for (const kind of kinds) window.addEventListener(kind, listener, { capture: true, passive: false });
  return () => {
    for (const kind of kinds) window.removeEventListener(kind, listener, { capture: true });
  };
}
