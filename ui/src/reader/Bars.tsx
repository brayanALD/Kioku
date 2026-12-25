import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  File,
  GalleryVertical,
  Images,
  Maximize,
  Minimize,
  MoveHorizontal,
  MoveVertical,
  PanelsTopLeft,
  RectangleVertical,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Menu } from "../controls/Menu";
import { Switch } from "../controls/Switch";
import type { PageView } from "../engine";
import type { Neighbours, Volume } from "../library/series";
import { FITS, type Fit } from "../preferences";
import { LIGHT_OPTIONS } from "./book/BookControls";
import type { Light } from "./book/look";
import { FIT_NAMES, STRIP_FIT_NAMES, VIEW_NAMES } from "./names";
import type { PanelTab } from "./Panel";
import { Scrubber } from "./Scrubber";
import { keyName, withKey, type Action, type Shortcuts } from "./shortcuts";
import { STRIP_FITS, type StripFit } from "./strip/StripView";
import { ZOOM_STEP } from "./zoom";

const FIT_ICONS: Record<Fit, LucideIcon> = {
  screen: RectangleVertical,
  width: MoveHorizontal,
  height: MoveVertical,
  original: Square,
};

const SHORT_FITS: Record<Fit, string> = { screen: "Entera", width: "Ancho", height: "Alto", original: "Real" };

const STRIP_FIT_ICONS: Record<StripFit, LucideIcon> = {
  comfort: RectangleVertical,
  window: MoveHorizontal,
  original: Square,
};
const SHORT_STRIP_FITS: Record<StripFit, string> = { comfort: "Cómodo", window: "Ventana", original: "Real" };

const VIEW_ICONS: Record<PageView, LucideIcon> = {
  single: File,
  double: Columns2,
  book: BookOpen,
  strip: GalleryVertical,
};

/** Atajo que elige cada vista. */
const VIEW_ACTIONS: Record<PageView, Action> = { single: "doublePage", double: "doublePage", book: "book", strip: "strip" };
const LIGHT_ACTIONS: Record<Light, Action> = {
  neutral: "lightNeutral",
  day: "lightDay",
  night: "lightNight",
  lamp: "lightLamp",
  oil: "lightOil",
  candle: "lightCandle",
  fire: "lightFire",
};

interface Props {
  shortcuts: Shortcuts;
  /** Tienen su propio sitio; si no, flotan sobre la página. */
  docked: boolean;
  openedId: number;
  title: string;
  onClose: () => void;
  volumes: Neighbours;
  onVolume: (volume: Volume | null) => void;
  /** Páginas a la vista, como "12-13". */
  shown: string;
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** Avanza (1) o retrocede (-1) una vista. */
  onStep: (step: -1 | 1) => void;
  /** Pide escribir el número de una página. */
  onJump: () => void;
  rightToLeft: boolean;
  onDirection: (rightToLeft: boolean) => void;
  view: PageView;
  onView: (view: PageView) => void;
  fit: Fit;
  onFit: (fit: Fit) => void;
  stripFit: StripFit;
  onStripFit: (fit: StripFit) => void;
  light: Light;
  onLight: (light: Light) => void;
  zoom: number;
  onZoom: (factor: number) => void;
  onZoomReset: () => void;
  onLoupe: () => void;
  onPanels: () => void;
  marked: boolean;
  onMark: () => void;
  panel: PanelTab | null;
  onPanel: (tab: PanelTab) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
}

/** Controles del lector: una sola barra arriba o tres grupos flotantes. */
export function Bars(props: Props) {
  const { docked, volumes, onVolume, shown, page, pageCount, view, fit, zoom, marked, panel, fullscreen, shortcuts } = props;
  /** Los nombres enseñan su atajo: así se aprenden sin abrir la lista. */
  const hint = (name: string, action: Action) => withKey(name, shortcuts, action);
  const keysOf = (action: Action) => (shortcuts[action][0] === undefined ? undefined : keyName(shortcuts[action][0]));
  const group = (name: string, children: ReactNode) => (
    <div className={docked ? `bar-group ${name}` : `bar-group ${name} surface`}>{children}</div>
  );
  return (
    <div className={docked ? "bars docked" : "bars"} role="toolbar" aria-label="Controles del lector">
      {group(
        "bar-title",
        <>
          <BarButton icon={ArrowLeft} label="Volver" title="Volver a la biblioteca (Esc)" onClick={props.onClose} />
          <h1 title={props.title}>{props.title}</h1>
          {(volumes.previous || volumes.next) && (
            <div className="volumes" role="group" aria-label="Tomos de la serie">
              <VolumeButton icon={SkipBack} name="Anterior" volume={volumes.previous} keys={keysOf("previousVolume")} onOpen={onVolume} />
              <VolumeButton icon={SkipForward} name="Siguiente" volume={volumes.next} keys={keysOf("nextVolume")} onOpen={onVolume} />
            </div>
          )}
        </>,
      )}
      {group(
        "bar-pages",
        <>
          <Scrubber
            openedId={props.openedId}
            shown={shown}
            page={page}
            pageCount={pageCount}
            rightToLeft={props.rightToLeft}
            onPage={props.onPage}
          />
          <div className="page-steps" role="group" aria-label="Páginas">
            <PageStep side={-1} rightToLeft={props.rightToLeft} title={hint} onStep={props.onStep} />
            <button className="page-number" title={hint("Ir a una página", "goTo")} onClick={props.onJump}>
              <output>
                {shown} / {pageCount}
              </output>
            </button>
            <PageStep side={1} rightToLeft={props.rightToLeft} title={hint} onStep={props.onStep} />
          </div>
          <Menu
            className="bar-view"
            icon={VIEW_ICONS[view]}
            label={VIEW_NAMES.find(([name]) => name === view)?.[1] ?? ""}
            title="Vista"
            items={VIEW_NAMES.map(([option, name]) => ({
              icon: VIEW_ICONS[option],
              label: name,
              checked: option === view,
              // Una y dos páginas comparten tecla: se enseña en la que se elegiría.
              keys: option === view ? undefined : keysOf(VIEW_ACTIONS[option]),
              onSelect: () => props.onView(option),
            }))}
          />
          {view !== "strip" && (
            <Switch className="bar-switch" label="Manga" checked={props.rightToLeft} onChange={props.onDirection} />
          )}
          {view === "strip" && (
            <Menu
              className="bar-fit"
              icon={STRIP_FIT_ICONS[props.stripFit]}
              label={SHORT_STRIP_FITS[props.stripFit]}
              title={hint("Ancho de la tira", "fit")}
              items={STRIP_FITS.map((option) => ({
                icon: STRIP_FIT_ICONS[option],
                label: STRIP_FIT_NAMES[option],
                checked: option === props.stripFit,
                onSelect: () => props.onStripFit(option),
              }))}
            />
          )}
          {view === "book" && (
            <Menu
              className="bar-fit"
              icon={LIGHT_OPTIONS.find(([light]) => light === props.light)?.[2]}
              label={LIGHT_OPTIONS.find(([light]) => light === props.light)?.[1] ?? ""}
              title="Luz"
              items={LIGHT_OPTIONS.map(([light, name, icon]) => ({
                icon,
                label: name,
                checked: light === props.light,
                keys: keysOf(LIGHT_ACTIONS[light]),
                onSelect: () => props.onLight(light),
              }))}
            />
          )}
          {(view === "single" || view === "double") && (
            <Menu
              className="bar-fit"
              icon={FIT_ICONS[fit]}
              label={SHORT_FITS[fit]}
              title={hint("Ajuste de página", "fit")}
              items={FITS.map((option) => ({
                icon: FIT_ICONS[option],
                label: FIT_NAMES[option],
                checked: option === fit,
                onSelect: () => props.onFit(option),
              }))}
            />
          )}
          <div className="zoom" role="group" aria-label="Zoom">
            <button className="button icon-only round" aria-label="Alejar" title={hint("Alejar", "zoomOut")} onClick={() => props.onZoom(1 / ZOOM_STEP)}>
              <ZoomOut />
            </button>
            <Menu
              label={`${Math.round(zoom * 100)} %`}
              title="Zoom y lupa"
              items={[
                { icon: ZoomIn, label: "Acercar", keys: keysOf("zoomIn"), onSelect: () => props.onZoom(ZOOM_STEP) },
                { icon: ZoomOut, label: "Alejar", keys: keysOf("zoomOut"), onSelect: () => props.onZoom(1 / ZOOM_STEP) },
                { icon: RotateCcw, label: "Quitar el zoom", keys: keysOf("zoomReset"), onSelect: props.onZoomReset },
                { icon: Search, label: "Lupa", keys: keysOf("loupe"), onSelect: props.onLoupe },
                ...(view === "single" || view === "double"
                  ? [{ icon: PanelsTopLeft, label: "Viñeta a viñeta", keys: keysOf("panels"), onSelect: props.onPanels }]
                  : []),
              ]}
            />
            <button className="button icon-only round" aria-label="Acercar" title={hint("Acercar", "zoomIn")} onClick={() => props.onZoom(ZOOM_STEP)}>
              <ZoomIn />
            </button>
          </div>
        </>,
      )}
      {group(
        "bar-tools",
        <>
          <BarButton
            icon={Bookmark}
            filled={marked}
            label={marked ? "Marcada" : "Marcar"}
            title={hint(marked ? "Quitar el marcador" : "Marcar la página", "bookmark")}
            aria-pressed={marked}
            onClick={props.onMark}
          />
          <BarButton
            icon={Images}
            label="Páginas"
            title={hint("Páginas", "pages")}
            aria-expanded={panel === "pages"}
            onClick={() => props.onPanel("pages")}
          />
          <BarButton
            icon={SlidersHorizontal}
            label="Ajustes"
            aria-expanded={panel === "settings"}
            onClick={() => props.onPanel("settings")}
          />
          <BarButton
            icon={fullscreen ? Minimize : Maximize}
            label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
            title={hint(fullscreen ? "Salir de pantalla completa" : "Pantalla completa", "fullscreen")}
            onClick={props.onFullscreen}
          />
        </>,
      )}
    </div>
  );
}

interface PageStepProps {
  /** Lado de la barra: la izquierda (-1) avanza en los manga. */
  side: -1 | 1;
  rightToLeft: boolean;
  title: (name: string, action: Action) => string;
  onStep: (step: -1 | 1) => void;
}

function PageStep({ side, rightToLeft, title, onStep }: PageStepProps) {
  const step = rightToLeft ? ((-side) as -1 | 1) : side;
  const label = step > 0 ? "Página siguiente" : "Página anterior";
  return (
    <button className="button icon-only round" aria-label={label} title={title(label, side < 0 ? "left" : "right")} onClick={() => onStep(step)}>
      {side < 0 ? <ChevronLeft /> : <ChevronRight />}
    </button>
  );
}

interface BarButtonProps extends ComponentProps<"button"> {
  icon: LucideIcon;
  label: string;
  filled?: boolean;
}

/** Botón de la barra. Con poco ancho solo se ve el icono. */
function BarButton({ icon: Icon, label, filled = false, ...button }: BarButtonProps) {
  return (
    <button className="button" aria-label={label} title={label} {...button}>
      <Icon fill={filled ? "currentColor" : "none"} />
      <span className="button-label">{label}</span>
    </button>
  );
}

interface VolumeButtonProps {
  icon: LucideIcon;
  name: string;
  volume: Volume | null;
  keys: string | undefined;
  onOpen: (volume: Volume | null) => void;
}

function VolumeButton({ icon: Icon, name, volume, keys, onOpen }: VolumeButtonProps) {
  const label = volume ? `${name}: ${volume.comic.title}` : `${name}: no hay`;
  return (
    <button
      className="button icon-only"
      aria-label={label}
      title={volume && keys ? `${label} (${keys})` : label}
      disabled={!volume}
      onClick={() => onOpen(volume)}
    >
      <Icon />
    </button>
  );
}
