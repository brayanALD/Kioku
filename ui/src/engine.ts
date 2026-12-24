// Única puerta de la interfaz hacia el motor en Rust.
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";

/** Cómic abierto en el lector. Su `id` solo vale para esta apertura. */
export interface OpenedComic {
  id: number;
  title: string;
  pageCount: number;
  startPage: number;
}

/** Ficha de la biblioteca. Un `id` mayor significa añadido más tarde. */
export interface Comic {
  id: number;
  title: string;
  path: string;
  page: number;
  pageCount: number;
  /** Mayor es más reciente; `null` si nunca se abrió. */
  readOrder: number | null;
}

export interface ImportProgress {
  done: number;
  total: number;
}

export interface ImportSummary {
  added: number;
  known: number;
  moved: number;
  cancelled: boolean;
  failed: { name: string; reason: string }[];
}

export type ImportKind = "files" | "folder";

export const engine = {
  startupComic: () => invoke<OpenedComic | null>("startup_comic"),
  libraryComics: () => invoke<Comic[]>("library_comics"),
  openComic: (id: number) => invoke<OpenedComic>("open_comic", { id }),
  removeComic: (id: number) => invoke<void>("remove_comic", { id }),
  import(kind: ImportKind, listener: (progress: ImportProgress) => void) {
    const onProgress = new Channel<ImportProgress>(listener);
    return invoke<ImportSummary | null>(`import_${kind}`, { onProgress });
  },
  cancelImport: () => invoke<void>("cancel_import"),
  saveProgress: (id: number, page: number) => invoke<void>("save_progress", { id, page }),
  closeComic: (id: number) => invoke<void>("close_comic", { id }),
};

/** El prefijo de `comic://` cambia según el sistema operativo. */
const IMAGES = convertFileSrc("", "comic");

export const pageUrl = (openedId: number, page: number) => `${IMAGES}page/${openedId}/${page}`;
export const coverUrl = (comicId: number) => `${IMAGES}cover/${comicId}`;
