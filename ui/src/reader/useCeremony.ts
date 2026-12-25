import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { fly, onImpatience, rectOf, type Flight, type Rect } from "../flight";
import type { BookHandle } from "./book/BookView";

/** De dónde sale el libro que se abre. */
export interface Entrance {
  /** Imagen de su portada. */
  cover: string;
  /** Portada de la biblioteca que viaja hasta la mesa. Sin ella, el libro ya está allí. */
  home: HTMLElement | null;
}

/**
 * La portada viaja, el libro espera cerrado sobre la mesa (`closed`, o `waiting` si no
 * viajó nada), se lee y se cierra.
 */
type Phase = "flying" | "waiting" | "closed" | "open" | "closing";

interface Options {
  /** `null` si el libro aparece ya abierto. */
  entrance: Entrance | null;
  /** Se sabe cómo son las páginas: el libro ya no cambiará de forma. */
  settled: boolean;
  /** El lector ya lo tapa todo. */
  onLanded: () => void;
}

/** Abrir el libro al entrar y cerrarlo al salir. */
export function useCeremony(book: RefObject<BookHandle | null>, { entrance, settled, onLanded }: Options) {
  const [phase, setPhase] = useState<Phase>(entrance ? (entrance.home ? "flying" : "waiting") : "open");
  const flight = useRef<Flight>(null);
  const landed = useEffectEvent(onLanded);

  useLayoutEffect(() => {
    if (!entrance?.home) return;
    const to = book.current?.closedRect();
    if (!to) {
      // Este cómic no empieza por una tapa, o este equipo no puede dibujar el libro.
      book.current?.skip();
      setPhase("open");
      return landed();
    }
    const current = fly(entrance.cover, rectOf(entrance.home), to, entrance.home);
    flight.current = current;
    let hurried = false;
    const calm = onImpatience(() => {
      hurried = true;
      book.current?.skip();
      current.skip();
    });
    let gone = false;
    void current.landed.then(() => {
      calm();
      if (gone) return;
      if (hurried) current.remove();
      setPhase(hurried ? "open" : "closed");
      landed();
    });
    return () => {
      gone = true;
      calm();
      current.remove();
    };
  }, []);

  useEffect(() => {
    if ((phase !== "closed" && phase !== "waiting") || !settled) return;
    const drawn = () => {
      flight.current?.remove();
      setPhase((now) => (now === "closing" ? now : "open"));
    };
    if (book.current) book.current.open(drawn);
    else drawn();
  }, [phase, settled]);

  /** Cierra el libro. Devuelve dónde queda su tapa, o `null` si no se cerró. */
  function leave(): Promise<Rect | null> {
    const view = book.current;
    if (!view || phase !== "open") return Promise.resolve(null);
    setPhase("closing");
    return new Promise((resolve) => {
      const calm = onImpatience(view.skip);
      view.close((closed) => {
        calm();
        resolve(closed ? view.closedRect() : null);
      });
    });
  }
  return { phase, leave };
}
