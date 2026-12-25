import {
  ArrowLeft,
  Bookmark,
  Images,
  Maximize,
  Minimize,
  MoveHorizontal,
  MoveVertical,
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
import { Choice } from "../controls/Choice";
import { Menu } from "../controls/Menu";
import { Switch } from "../controls/Switch";
import type { PageView } from "../engine";
import type { Neighbours, Volume } from "../library/series";
import { FITS, type Fit } from "../preferences";
import { FIT_NAMES, VIEW_NAMES, type PanelTab } from "./Panel";
import { ZOOM_STEP } from "./zoom";

const FIT_ICONS: Record<Fit, LucideIcon> = {
  screen: RectangleVertical,
  width: MoveHorizontal,
  height: MoveVertical,
  original: Square,
};

const SHORT_FITS: Record<Fit, string> = { screen: "Entera", width: "Ancho", height: "Alto", original: "Real" };

interface Props {
  /** Tienen su propio sitio; si no, flotan sobre la página. */
  docked: boolean;
  title: string;
  onClose: () => void;
  volumes: Neighbours;
  onVolume: (volume: Volume | null) => void;
  /** Páginas a la vista, como "12-13". */
  shown: string;
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  rightToLeft: boolean;
  onDirection: (rightToLeft: boolean) => void;
  view: PageView;
  onView: (view: PageView) => void;
  fit: Fit;
  onFit: (fit: Fit) => void;
  zoom: number;
  onZoom: (factor: number) => void;
  onZoomReset: () => void;
  onLoupe: () => void;
  marked: boolean;
  onMark: () => void;
  panel: PanelTab | null;
  onPanel: (tab: PanelTab) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
}

/** Controles del lector: una sola barra arriba o tres grupos flotantes. */
export function Bars(props: Props) {
  const { docked, volumes, onVolume, shown, page, pageCount, view, fit, zoom, marked, panel, fullscreen } = props;
  const group = (name: string, children: ReactNode) => (
    <div className={docked ? `bar-group ${name}` : `bar-group ${name} surface`}>{children}</div>
  );
  return (
    <div className={docked ? "bars docked" : "bars"} role="toolbar" aria-label="Controles del lector">
      {group(
        "bar-title",
        <>
          <BarButton icon={ArrowLeft} label="Volver" onClick={props.onClose} />
          <h1 title={props.title}>{props.title}</h1>
          {(volumes.previous || volumes.next) && (
            <div className="volumes" role="group" aria-label="Tomos de la serie">
              <VolumeButton icon={SkipBack} name="Anterior" volume={volumes.previous} onOpen={onVolume} />
              <VolumeButton icon={SkipForward} name="Siguiente" volume={volumes.next} onOpen={onVolume} />
            </div>
          )}
        </>,
      )}
      {group(
        "bar-pages",
        <>
          <input
            type="range"
            dir={props.rightToLeft ? "rtl" : "ltr"}
            aria-label="Página"
            aria-valuetext={`Página ${shown} de ${pageCount}`}
            min={0}
            max={pageCount - 1}
            disabled={pageCount === 1}
            value={page}
            onChange={(event) => props.onPage(Number(event.target.value))}
          />
          <output>
            {shown} / {pageCount}
          </output>
          <Choice label="Vista" value={view} options={VIEW_NAMES} onChange={props.onView} />
          <Switch className="bar-switch" label="Manga" checked={props.rightToLeft} onChange={props.onDirection} />
          {view !== "book" && (
            <Menu
              className="bar-fit"
              icon={FIT_ICONS[fit]}
              label={SHORT_FITS[fit]}
              title="Ajuste de página"
              items={FITS.map((option) => ({
                icon: FIT_ICONS[option],
                label: FIT_NAMES[option],
                checked: option === fit,
                onSelect: () => props.onFit(option),
              }))}
            />
          )}
          <div className="zoom" role="group" aria-label="Zoom">
            <button className="button icon-only round" aria-label="Alejar" onClick={() => props.onZoom(1 / ZOOM_STEP)}>
              <ZoomOut />
            </button>
            <Menu
              label={`${Math.round(zoom * 100)} %`}
              title="Zoom y lupa"
              items={[
                { icon: ZoomIn, label: "Acercar", onSelect: () => props.onZoom(ZOOM_STEP) },
                { icon: ZoomOut, label: "Alejar", onSelect: () => props.onZoom(1 / ZOOM_STEP) },
                { icon: RotateCcw, label: "Quitar el zoom", onSelect: props.onZoomReset },
                { icon: Search, label: "Lupa", onSelect: props.onLoupe },
              ]}
            />
            <button className="button icon-only round" aria-label="Acercar" onClick={() => props.onZoom(ZOOM_STEP)}>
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
            aria-pressed={marked}
            onClick={props.onMark}
          />
          <BarButton
            icon={Images}
            label="Páginas"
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
            onClick={props.onFullscreen}
          />
        </>,
      )}
    </div>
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
  onOpen: (volume: Volume | null) => void;
}

function VolumeButton({ icon: Icon, name, volume, onOpen }: VolumeButtonProps) {
  const label = volume ? `${name}: ${volume.comic.title}` : `${name}: no hay`;
  return (
    <button className="button icon-only" aria-label={label} title={label} disabled={!volume} onClick={() => onOpen(volume)}>
      <Icon />
    </button>
  );
}
