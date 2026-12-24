// Única puerta de la interfaz hacia el motor en Rust.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export interface OpenedComic {
  id: number;
  title: string;
  pageCount: number;
  startPage: number;
}

export interface LastRead {
  title: string;
  page: number;
  pageCount: number;
}

export const engine = {
  startupComic: () => invoke<OpenedComic | null>("startup_comic"),
  pickComic: () => invoke<OpenedComic | null>("pick_comic"),
  lastRead: () => invoke<LastRead | null>("last_read"),
  continueReading: () => invoke<OpenedComic>("continue_reading"),
  saveProgress: (id: number, page: number) => invoke<void>("save_progress", { id, page }),
  closeComic: (id: number) => invoke<void>("close_comic", { id }),
};

/** Dirección de una página. El prefijo cambia según el sistema operativo. */
export function pageUrl(id: number, page: number): string {
  return `${convertFileSrc("", "comic")}${id}/${page}`;
}
