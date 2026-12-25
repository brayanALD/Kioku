import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { t } from "../i18n";
import type { LoadPage } from "../pageImages";
import { panelAt } from "../pagePanels";
import { WHOLE, type Area } from "../pageShape";
import { MAX_ZOOM, MIN_ZOOM, type Point } from "./zoom";

/** Parte de la ventana que ocupa la viñeta ampliada. */
const FILL = 0.96;
/** Aumento sobre un punto cuando no se distinguen viñetas. */
const POINT_ZOOM = 2.2;

interface Focus {
  page: number;
  panels: Area[];
  index: number;
}

interface Options {
  stage: RefObject<HTMLDivElement | null>;
  load: LoadPage;
  pageCount: number;
  rightToLeft: boolean;
  zoom: number;
  zoomTo: (zoom: number) => void;
  /** Lleva la página a la vista. */
  onPage: (page: number) => void;
  onLeave: (step: -1 | 1) => void;
  say: (text: string) => void;
}

const canvasOf = (stage: HTMLElement | null, page: number) =>
  stage?.querySelector<HTMLCanvasElement>(`canvas.page:not(.waiting)[data-page="${page}"]`) ?? null;

/** Lectura viñeta a viñeta: cada paso amplía la siguiente, y al acabar la página, sigue en otra. */
export function usePanels({ stage, load, pageCount, rightToLeft, zoom, zoomTo, onPage, onLeave, say }: Options) {
  const [focus, setFocus] = useState<Focus | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function read(page: number): Promise<Area[] | null> {
    request.current?.abort();
    const closing = new AbortController();
    request.current = closing;
    try {
      const image = await load(page, true, closing.signal);
      try {
        return closing.signal.aborted ? null : await image.panels(rightToLeft);
      } finally {
        image.release();
      }
    } catch {
      return null;
    }
  }

  function stop() {
    request.current?.abort();
    if (!focus) return;
    setFocus(null);
    zoomTo(1);
  }

  /** Deja de seguir las viñetas sin cambiar el zoom. */
  function drop() {
    request.current?.abort();
    setFocus(null);
  }

  /** Amplía la viñeta que hay bajo un punto de la ventana. */
  async function start({ x, y }: Point) {
    const canvases = [...(stage.current?.querySelectorAll<HTMLCanvasElement>("canvas.page:not(.waiting)") ?? [])];
    const away = (canvas: HTMLCanvasElement) => {
      const { left, right } = canvas.getBoundingClientRect();
      return Math.max(left - x, 0, x - right);
    };
    const [canvas] = canvases.sort((a, b) => away(a) - away(b));
    if (!canvas) return;
    const page = Number(canvas.dataset.page);
    const box = canvas.getBoundingClientRect();
    const at = { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
    const panels = await read(page);
    if (!panels) return;
    if (panels.length > 0) return setFocus({ page, panels, index: panelAt(panels, at.x, at.y) });
    say(t.reader.hints.noPanels);
    const side = 1 / POINT_ZOOM;
    const inside = (center: number) => Math.min(Math.max(center - side / 2, 0), 1 - side);
    setFocus({ page, panels: [{ x: inside(at.x), y: inside(at.y), width: side, height: side }], index: 0 });
  }

  async function step(by: -1 | 1) {
    if (!focus) return;
    const index = focus.index + by;
    if (focus.panels[index]) return setFocus({ ...focus, index });
    const page = focus.page + by;
    if (page < 0 || page >= pageCount) {
      stop();
      return onLeave(by);
    }
    // Se miran antes de pasar: así se llega directamente a la viñeta.
    const found = await read(page);
    if (!found) return;
    const panels = found.length > 0 ? found : [WHOLE];
    onPage(page);
    setFocus({ page, panels, index: by > 0 ? 0 : panels.length - 1 });
  }

  // La página puede tardar en dibujarse: se espera a que esté para llevar la vista.
  const panel = focus?.panels[focus.index];
  useLayoutEffect(() => {
    if (!focus || !panel) return;
    let frame = 0;
    const place = () => {
      const view = stage.current;
      const canvas = canvasOf(view, focus.page);
      if (!view || !canvas) {
        frame = requestAnimationFrame(place);
        return;
      }
      const box = canvas.getBoundingClientRect();
      const wanted =
        zoom *
        Math.min(
          (view.clientWidth * FILL) / (box.width * panel.width),
          (view.clientHeight * FILL) / (box.height * panel.height),
        );
      const limited = Math.min(Math.max(wanted, MIN_ZOOM), MAX_ZOOM);
      // Al cambiar el zoom se vuelve a pasar por aquí, ya con las medidas nuevas.
      if (Math.abs(limited / zoom - 1) > 0.01) return zoomTo(limited);
      const middle = view.getBoundingClientRect();
      view.scrollBy({
        left: box.left + (panel.x + panel.width / 2) * box.width - middle.left - view.clientWidth / 2,
        top: box.top + (panel.y + panel.height / 2) * box.height - middle.top - view.clientHeight / 2,
        behavior: "instant",
      });
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [focus, panel, zoom]);

  return {
    active: focus !== null,
    /** "3 de 6", para enseñarlo al pasar. */
    place: focus && focus.panels.length > 1 ? `${focus.index + 1} / ${focus.panels.length}` : null,
    start,
    step,
    stop,
    drop,
  };
}
