// Única puerta de la interfaz hacia el motor en Rust.
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Páginas de una en una, por parejas, como un libro abierto o seguidas en vertical. */
export type PageView = "single" | "double" | "book" | "strip";

/** Modo de lectura, propio de cada cómic. */
export interface ReadingMode {
  /** Modo manga: se avanza hacia la izquierda. `null` si nadie lo ha decidido. */
  rightToLeft: boolean | null;
  /** `null` si aún no se ha elegido para este cómic. */
  view: PageView | null;
  /** Por parejas, la primera va sola. */
  firstAlone: boolean;
  /** Los márgenes vacíos no se dibujan. */
  trim: boolean;
}

/** Ancho y alto en píxeles. */
export type PageSize = [number, number];

/** Cómic abierto en el lector. Su `id` solo vale para esta apertura. */
export interface OpenedComic {
  id: number;
  /** Ficha en la biblioteca, o `null` si no se pudo guardar. */
  comicId: number | null;
  /** Se ha añadido a la biblioteca al abrirlo. */
  added: boolean;
  title: string;
  pageCount: number;
  startPage: number;
  /** Parte de esa página ya leída, si se lee en vertical. */
  startOffset: number;
  /** Parece un webtoon. */
  strip: boolean;
  /** Su formato puede guardar el texto de las páginas. */
  searchable: boolean;
  mode: ReadingMode;
  bookmarks: number[];
}

/** Datos descriptivos. Un texto vacío significa que no se conoce. */
export interface ComicDetails {
  series: string;
  volume: string;
  number: string;
  title: string;
  author: string;
  publisher: string;
  genre: string;
}

/** Datos que varios cómics pueden tener iguales. */
export type SharedDetails = Partial<Pick<ComicDetails, "series" | "author" | "publisher" | "genre">>;

/** Ficha de la biblioteca. Un `id` mayor significa añadido más tarde. */
export interface Comic {
  id: number;
  /** Nombre completo, ya compuesto a partir de `details`. */
  title: string;
  details: ComicDetails;
  /** Sus datos se corrigieron a mano. */
  edited: boolean;
  path: string;
  page: number;
  pageCount: number;
  /** Mayor es más reciente; `null` si no se ha empezado y 0 si solo se marcó como leído. */
  readOrder: number | null;
  /** Última lectura, en segundos desde 1970. */
  readAt: number | null;
  /** Se terminó alguna vez, aunque ahora se esté releyendo. */
  finished: boolean;
  /** Se lee de derecha a izquierda. */
  manga: boolean;
  /** Alguien eligió su sentido, o lo dice su archivo. */
  directionKnown: boolean;
  favorite: boolean;
  /** Se buscó su archivo y no estaba, con su unidad conectada. */
  lost: boolean;
}

/** Un archivo está, falta, o vive en una unidad que ahora no responde. */
export type Presence = "here" | "gone" | "offline";

/** Carpeta en la que se buscan cómics nuevos. */
export interface Folder {
  id: number;
  path: string;
  /** Última revisión, en segundos desde 1970. */
  checkedAt: number | null;
  presence: Presence;
}

export interface Collection {
  id: number;
  name: string;
  /** En el orden dado a mano; los recién añadidos, al final. */
  comics: number[];
  /** Se muestran en ese orden. `null` si nadie los ha ordenado. */
  byHand: boolean | null;
}

/** Tamaño de una tarjeta Bento, de menor a mayor. */
export type TileSize = "small" | "medium" | "portrait" | "tall" | "wide" | "large";

/** Lo que muestra una tarjeta. `continue` es la lectura a medias más reciente. */
export type TileTarget =
  | { kind: "continue" }
  | { kind: "comic" | "collection"; value: number }
  | { kind: "series"; value: string };

export interface Tile {
  target: TileTarget;
  size: TileSize;
  featured: boolean;
}

/** Distribución Bento guardada. */
export interface Layout {
  name: string;
  /** Ancho aproximado de una celda, en píxeles. */
  cell: number;
  gap: number;
  /** Las tarjetas pequeñas suben a rellenar los huecos. */
  dense: boolean;
  /** Tras las tarjetas elegidas sigue el resto de la biblioteca. */
  showRest: boolean;
  tiles: Tile[];
}

export type SavedLayout = Layout & { id: number };

/** Monitor conectado, con su tamaño en píxeles. */
export interface Screen {
  name: string;
  width: number;
  height: number;
  primary: boolean;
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
  /** Solo al revisar la biblioteca. */
  review: Review | null;
}

export interface Review {
  /** Cómics que no están en su sitio. */
  lost: number;
  /** De ellos, los que en la revisión anterior sí estaban. */
  newlyLost: number;
  /** Unidades que no responden y cuántos cómics hay en ellas. */
  offline: { place: string; comics: number }[];
  goneFolders: string[];
}

/** Lo que cambia al recuperar una copia de seguridad. */
export interface BackupChanges {
  /** Cómics de la copia. */
  total: number;
  updated: number;
  added: number;
  /** De los añadidos, los que no están en este equipo. */
  absent: number;
  /** Colecciones nuevas o con cambios. */
  collections: number;
  /** Colecciones que desaparecen. */
  dropped: number;
  layouts: number;
  /** Carpetas de red que la copia añade. */
  networks: string[];
}

/** Sumar la copia a lo que hay, o dejarlo como en la copia. */
export type RestoreMode = "merge" | "replace";

export interface BackupPreview extends Record<RestoreMode, BackupChanges> {
  name: string;
  /** Segundos desde 1970. */
  created: number;
  /** Lleva también los ajustes de Kioku. */
  preferences: boolean;
}

/** Espacio que ocupa cada cosa, en bytes. */
export interface Storage {
  library: number;
  /** Copias que Kioku hizo de la biblioteca antes de cambiarla. */
  copies: number;
  covers: number;
  /** Portadas de cómics que ya no están en la biblioteca. */
  unusedCovers: number;
  browser: number;
  comics: number;
  /** Cómics que no se han podido medir. */
  unmeasured: number;
}

/** Ajustes de la interfaz que viajan con una copia, por su nombre. */
export type Preferences = Record<string, string>;

/** Por dónde va una lectura. */
export interface Progress {
  page: number;
  /** Parte de la página ya leída, de 0 a 1. Solo importa en vertical. */
  offset: number;
  /** Se ha llegado al final. */
  ended: boolean;
}

/** Palabra de una página y su sitio en ella, en partes de 0 a 1. */
export type Word = readonly [text: string, left: number, top: number, right: number, bottom: number];

/** `dropped` es lo último que se ha soltado en la ventana. */
export type ImportKind = "files" | "folder" | "dropped";

/** Algo se arrastra desde Windows sobre la ventana. */
export interface Drag {
  phase: "over" | "left" | "dropped";
  /** Archivos y carpetas; ninguno si es otra cosa, como un texto. */
  items: number;
  /** Es un solo archivo. */
  single: boolean;
}

/** Archivo elegido para un cómic perdido: es el mismo, o su contenido es otro. */
export type Located = { kind: "same" } | { kind: "different"; pages: number };

export const engine = {
  /** Idioma de los errores y de los diálogos de Windows. */
  setLanguage: (language: string) => invoke<void>("set_language", { language }),
  startupComic: () => invoke<OpenedComic | null>("startup_comic"),
  /** Avisa cuando se abre un cómic desde Windows. Devuelve cómo dejar de escuchar. */
  onOpenRequested(listener: () => void) {
    const listening = listen("open-requested", listener);
    return () => void listening.then((stop) => stop());
  },
  onDrag(listener: (drag: Drag) => void) {
    const listening = listen<Drag>("drag", ({ payload }) => listener(payload));
    return () => void listening.then((stop) => stop());
  },
  /** Alguien quiere cerrar la ventana, que espera a `closeApp` o `stayOpen`. */
  onCloseRequested(listener: () => void) {
    const listening = listen("close-requested", listener);
    return () => void listening.then((stop) => stop());
  },
  /** Hay que decirlo enseguida: si no, Kioku se cierra sin esperar a la interfaz. */
  closingHeard: () => invoke<void>("closing_heard"),
  stayOpen: () => invoke<void>("stay_open"),
  /** Termina lo que esté a medias y cierra Kioku. */
  closeApp: () => invoke<void>("close_app"),
  /** Abre el archivo que se ha soltado en la ventana. */
  openDropped: () => invoke<OpenedComic | null>("open_dropped"),
  libraryComics: () => invoke<Comic[]>("library_comics"),
  openComic: (id: number) => invoke<OpenedComic>("open_comic", { id }),
  /** Si el archivo de un cómic está. Si falta, queda anotado en su ficha. */
  comicPresence: (id: number) => invoke<Presence>("comic_presence", { id }),
  /** Pide el archivo de un cómic perdido. `null` si se cancela. */
  locateComic: (id: number) => invoke<Located | null>("locate_comic", { id }),
  /** Acepta el archivo elegido aunque su contenido sea otro. */
  useLocatedComic: (id: number) => invoke<void>("use_located_comic", { id }),
  removeComics: (comics: number[]) => invoke<void>("remove_comics", { comics }),
  editDetails: (id: number, details: ComicDetails) => invoke<void>("edit_details", { id, details }),
  detectDetails: (id: number) => invoke<void>("detect_details", { id }),
  /** Corrige lo que comparten varios cómics. Los datos ausentes no cambian. */
  editSharedDetails: (comics: number[], change: SharedDetails) => invoke<void>("edit_shared_details", { comics, change }),
  setFavorite: (comics: number[], favorite: boolean) => invoke<void>("set_favorite", { comics, favorite }),
  setRead: (comics: number[], read: boolean) => invoke<void>("set_read", { comics, read }),
  /** Con `null`, vuelve a no haberlo elegido nadie. */
  setDirection: (comics: number[], rightToLeft: boolean | null) =>
    invoke<void>("set_direction", { comics, rightToLeft }),
  collections: () => invoke<Collection[]>("collections"),
  createCollection: (name: string, comics: number[]) => invoke<number>("create_collection", { name, comics }),
  renameCollection: (id: number, name: string) => invoke<void>("rename_collection", { id, name }),
  deleteCollection: (id: number) => invoke<void>("delete_collection", { id }),
  addToCollection: (id: number, comics: number[]) => invoke<void>("add_to_collection", { id, comics }),
  removeFromCollection: (id: number, comics: number[]) => invoke<void>("remove_from_collection", { id, comics }),
  /** Ordena una colección a mano. Con `null` deja de mostrarse así, pero conserva el orden. */
  arrangeCollection: (id: number, order: number[] | null) => invoke<void>("arrange_collection", { id, order }),
  layouts: () => invoke<SavedLayout[]>("layouts"),
  /** Reemplaza la distribución `id`, o crea una si es `null`. Devuelve su número. */
  saveLayout: (id: number | null, layout: Layout) => invoke<number>("save_layout", { id, layout }),
  deleteLayout: (id: number) => invoke<void>("delete_layout", { id }),
  /** `replaces` es la carpeta de la biblioteca que ahora está en otro sitio. */
  import(kind: ImportKind, listener: (progress: ImportProgress) => void, replaces?: number) {
    const onProgress = new Channel<ImportProgress>(listener);
    return invoke<ImportSummary | null>(`import_${kind}`, { onProgress, replaces });
  },
  /** Busca cómics nuevos en las carpetas de la biblioteca y anota los que faltan. */
  review(listener: (progress: ImportProgress) => void) {
    return invoke<ImportSummary>("review_library", { onProgress: new Channel<ImportProgress>(listener) });
  },
  folders: () => invoke<Folder[]>("library_folders"),
  /** Deja de revisar una carpeta. Sus cómics siguen en la biblioteca. */
  forgetFolder: (id: number) => invoke<void>("forget_folder", { id }),
  /** Pide dónde guardar una copia. `null` si se cancela. `day` propone el nombre. */
  exportBackup: (preferences: Preferences, day: string) =>
    invoke<{ name: string; comics: number; bytes: number } | null>("export_backup", { preferences, day }),
  /** Pide una copia y dice qué cambiaría, sin cambiar nada. `null` si se cancela. */
  chooseBackup: () => invoke<BackupPreview | null>("choose_backup"),
  /** Recupera la copia elegida. */
  restoreBackup: (mode: RestoreMode) =>
    invoke<{ changes: BackupChanges; preferences: Preferences }>("restore_backup", { mode }),
  /** Deja la biblioteca como estaba antes de la última recuperación. */
  undoRestore: () => invoke<void>("undo_restore"),
  storage: () => invoke<Storage>("storage"),
  /** Borra portadas, que se vuelven a crear al verse. */
  clearCovers: (unusedOnly: boolean) => invoke<void>("clear_covers", { unusedOnly }),
  clearCopies: () => invoke<void>("clear_copies"),
  cancelImport: () => invoke<void>("cancel_import"),
  saveProgress: (id: number, progress: Progress) => invoke<void>("save_progress", { id, ...progress }),
  saveMode: (id: number, mode: ReadingMode) => invoke<void>("save_mode", { id, mode }),
  /** Aplica un modo a varios cómics de la biblioteca, por su ficha. */
  saveModeFor: (comics: number[], mode: ReadingMode) => invoke<void>("save_mode_for", { comics, mode }),
  saveBookmark: (id: number, page: number, marked: boolean) =>
    invoke<void>("save_bookmark", { id, page, marked }),
  /** `null` en las páginas cuyo tamaño no se pudo conocer. */
  pageSizes: (id: number) => invoke<(PageSize | null)[]>("page_sizes", { id }),
  /** Texto de una página. Vacío si solo tiene imágenes. */
  pageWords: (id: number, page: number) => invoke<Word[]>("page_words", { id, page }),
  screens: () => invoke<Screen[]>("screens"),
  /** `screen` es el nombre de un monitor; `null`, el que ocupa la ventana. */
  setFullscreen: (fullscreen: boolean, screen: string | null) =>
    invoke<void>("set_fullscreen", { fullscreen, screen }),
  closeComic: (id: number) => invoke<void>("close_comic", { id }),
};

/** El prefijo de `comic://` cambia según el sistema operativo. */
const IMAGES = convertFileSrc("", "comic");

export const pageUrl = (openedId: number, page: number) => `${IMAGES}page/${openedId}/${page}`;
export const thumbnailUrl = (openedId: number, page: number) => `${IMAGES}thumb/${openedId}/${page}`;
/**
 * El sentido decide qué lado de una cubierta desplegada es la tapa. Kioku ya lo sabe: aquí solo
 * distingue una dirección de otra, para que la imagen se vuelva a pedir al cambiarlo.
 */
export const coverUrl = ({ id, manga = false }: { id: number; manga?: boolean }, large = false) =>
  `${IMAGES}${large ? "cover-large" : "cover"}/${id}${manga ? "?manga" : ""}`;
