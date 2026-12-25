import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Folder,
  Layers,
  Maximize2,
  Pencil,
  Pin,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Save,
  Scaling,
  Search,
  Square,
  StretchHorizontal,
  StretchVertical,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Menu } from "../../controls/Menu";
import { Slider } from "../../controls/Slider";
import { Switch } from "../../controls/Switch";
import type { Tile, TileSize, TileTarget } from "../../engine";
import { NameDialog } from "../NameDialog";
import { plain } from "../places";
import { contentName, contentOf, type Item, type Shelf } from "./content";
import { CELL_RANGE, DEFAULTS, GAP_RANGE, putTile, removeTile, stepTile, targetKey } from "./layout";
import type { Layouts } from "./useLayouts";

const SIZE_OPTIONS = [
  ["small", "Pequeña", Square],
  ["medium", "Media", RectangleHorizontal],
  ["portrait", "Vertical", RectangleVertical],
  ["tall", "Alta", StretchVertical],
  ["wide", "Ancha", StretchHorizontal],
  ["large", "Grande", Maximize2],
] as const satisfies readonly (readonly [TileSize, string, LucideIcon])[];

interface PanelProps {
  layouts: Layouts;
  shelf: Shelf;
  onAdd: (tile: Tile) => void;
  onClose: () => void;
  onError: (reason: unknown) => void;
}

/** Panel lateral del modo Organizar. Nada se guarda hasta pulsar Listo. */
export function OrganizerPanel({ layouts, shelf, onAdd, onClose, onError }: PanelProps) {
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { saved, id, layout, edit } = layouts;
  const view = layout ?? DEFAULTS;
  const name = saved.find((other) => other.id === id)?.name;

  return (
    <aside className="sidebar surface organizer" aria-label="Organizar">
      <div>
        <h1>Organizar</h1>
        <p>Arrastra una tarjeta para moverla. Elígela para cambiar su tamaño.</p>
      </div>

      <div className="sidebar-scroll">
        <section>
          <h2>Distribuciones</h2>
          <button className="nav-item" aria-current={id === null || undefined} onClick={() => layouts.choose(null)}>
            <strong>Automática</strong>
          </button>
          {id === null && layouts.changed && <p>Al pulsar Listo se guardará como una distribución nueva.</p>}
          {saved.map((other) => (
            <button
              key={other.id}
              className="nav-item"
              aria-current={other.id === id || undefined}
              onClick={() => {
                setDeleting(false);
                layouts.choose(other.id);
              }}
            >
              <strong>{other.name}</strong>
            </button>
          ))}
          {deleting && name !== undefined ? (
            <div className="organizer-confirm" role="alert">
              <p>¿Eliminar «{name}»? Tus cómics no cambian.</p>
              <button
                className="button danger"
                onClick={() => {
                  setDeleting(false);
                  layouts.remove().catch(onError);
                }}
              >
                Eliminar
              </button>
              <button className="button" autoFocus onClick={() => setDeleting(false)}>
                Cancelar
              </button>
            </div>
          ) : (
            <div className="organizer-actions">
              <button className="button" onClick={() => setNaming("new")}>
                <Save />
                Guardar como
              </button>
              {name !== undefined && (
                <>
                  <button
                    className="button icon-only"
                    aria-label="Renombrar distribución"
                    title="Renombrar distribución"
                    onClick={() => setNaming("rename")}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="button icon-only"
                    aria-label="Eliminar distribución"
                    title="Eliminar distribución"
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        <AddTile shelf={shelf} tiles={layout?.tiles ?? null} onAdd={onAdd} />

        <Slider
          label="Tamaño de las tarjetas"
          value={view.cell}
          range={CELL_RANGE}
          step={10}
          unit="px"
          onChange={(cell) => edit((current) => ({ ...current, cell }))}
        />
        <Slider
          label="Espacio entre tarjetas"
          value={view.gap}
          range={GAP_RANGE}
          step={2}
          unit="px"
          onChange={(gap) => edit((current) => ({ ...current, gap }))}
        />
        <Switch
          label="Rellenar los huecos"
          checked={view.dense}
          onChange={(dense) => edit((current) => ({ ...current, dense }))}
        />
        <Switch
          label="Mostrar el resto"
          hint="Añade al final lo que no has elegido."
          checked={view.showRest}
          onChange={(showRest) => edit((current) => ({ ...current, showRest }))}
        />
      </div>

      <div className="sidebar-foot">
        <button className="button" disabled={layout === null} onClick={layouts.restore}>
          <RotateCcw />
          Restaurar la automática
        </button>
        <div className="organizer-actions">
          <button
            className="button"
            onClick={() => {
              layouts.discard();
              onClose();
            }}
          >
            {layouts.changed ? "Descartar" : "Salir"}
          </button>
          <button
            className="button primary"
            disabled={!layouts.changed}
            onClick={() => layouts.apply().then(onClose, onError)}
          >
            <Check />
            Listo
          </button>
        </div>
      </div>

      {naming && (
        <NameDialog
          title={naming === "new" ? "Guardar distribución" : "Renombrar distribución"}
          initial={naming === "new" ? "" : (name ?? "")}
          action="Guardar"
          onSubmit={naming === "new" ? layouts.saveAs : layouts.rename}
          onClose={() => setNaming(null)}
        />
      )}
    </aside>
  );
}

const MATCHES = 6;
const ICONS = { continue: BookOpen, comic: BookOpen, series: Layers, collection: Folder };

interface AddTileProps {
  shelf: Shelf;
  /** `null` en la automática: aún no hay tarjetas elegidas. */
  tiles: Tile[] | null;
  onAdd: PanelProps["onAdd"];
}

/** Busca un cómic, una serie o una colección para darle su propia tarjeta. */
function AddTile({ shelf, tiles, onAdd }: AddTileProps) {
  const [query, setQuery] = useState("");
  const all = useMemo(() => {
    const targets: TileTarget[] = [
      { kind: "continue" },
      ...shelf.collections.map(({ id }): TileTarget => ({ kind: "collection", value: id })),
      ...[...shelf.series.values()].map(({ name }): TileTarget => ({ kind: "series", value: name })),
      ...[...shelf.comics.keys()].map((id): TileTarget => ({ kind: "comic", value: id })),
    ];
    return targets.map((target) => {
      const content = target.kind === "continue" ? null : contentOf(target, shelf);
      const name = content ? contentName(content) : "Continuar leyendo";
      return { target, name, text: plain(name) };
    });
  }, [shelf]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const used = new Set(tiles?.map(({ target }) => targetKey(target)));
  const matches =
    words.length === 0
      ? []
      : all
          .filter(({ target, text }) => words.every((word) => text.includes(word)) && !used.has(targetKey(target)))
          .slice(0, MATCHES);

  return (
    <section>
      <h2>Añadir una tarjeta</h2>
      <label className="search">
        <Search />
        <input
          type="search"
          placeholder="Buscar por nombre"
          aria-label="Buscar una tarjeta para añadir"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {matches.map(({ target, name }) => {
        const Icon = ICONS[target.kind];
        return (
          <button
            key={targetKey(target)}
            className="nav-item"
            title={name}
            onClick={() => {
              setQuery("");
              onAdd({ target, size: "medium", featured: false });
            }}
          >
            <Icon />
            <strong>{name}</strong>
          </button>
        );
      })}
      {words.length > 0 && matches.length === 0 && <p>Nada nuevo con ese nombre.</p>}
    </section>
  );
}

interface ToolbarProps {
  layouts: Layouts;
  /** Tarjeta elegida en el tablero. */
  selected: Item | null;
  onRemoved: () => void;
}

/** Tarjeta elegida, tal como está en la distribución o como sale de la automática. */
export const tileOf = (item: Item, tiles: Tile[] | undefined): Tile | null =>
  tiles?.find(({ target }) => targetKey(target) === item.key) ??
  (item.target && { target: item.target, size: item.size, featured: item.featured });

export function TileToolbar({ layouts, selected, onRemoved }: ToolbarProps) {
  const tile = selected && tileOf(selected, layouts.layout?.tiles);
  if (!selected || !tile) {
    return (
      <div className="surface tile-toolbar" role="toolbar" aria-label="Tarjeta elegida">
        <strong>Elige una tarjeta</strong>
      </div>
    );
  }
  const placed = layouts.layout?.tiles.some(({ target }) => targetKey(target) === selected.key) ?? selected.placed;
  const change = (tiles: (current: Tile[]) => Tile[]) =>
    layouts.edit((layout) => ({ ...layout, tiles: tiles(layout.tiles) }));
  return (
    <div className="surface tile-toolbar" role="toolbar" aria-label="Tarjeta elegida">
      <strong>{selected.key === "continue" ? "Continuar leyendo" : contentName(selected.content)}</strong>
      <Menu
        icon={Scaling}
        label={SIZE_OPTIONS.find(([size]) => size === tile.size)?.[1] ?? "Tamaño"}
        title="Tamaño"
        items={SIZE_OPTIONS.map(([size, name, icon]) => ({
          icon,
          label: name,
          checked: size === tile.size,
          onSelect: () => change((tiles) => putTile(tiles, { ...tile, size })),
        }))}
      />
      <button
        className="button icon-only"
        aria-label="Mover antes"
        title="Mover antes"
        onClick={() => change((tiles) => stepTile(tiles, tile, -1))}
      >
        <ArrowLeft />
      </button>
      <button
        className="button icon-only"
        aria-label="Mover después"
        title="Mover después"
        onClick={() => change((tiles) => stepTile(tiles, tile, 1))}
      >
        <ArrowRight />
      </button>
      <button
        className="button icon-only"
        aria-label="Destacar"
        title="Destacar"
        aria-pressed={tile.featured}
        onClick={() => change((tiles) => putTile(tiles, { ...tile, featured: !tile.featured }))}
      >
        <Pin />
      </button>
      <button
        className="button icon-only"
        aria-label="Quitar la tarjeta"
        title={placed ? "Quitar la tarjeta" : "Quitar la tarjeta (forma parte del resto de la biblioteca)"}
        disabled={!placed}
        onClick={() => {
          change((tiles) => removeTile(tiles, tile.target));
          onRemoved();
        }}
      >
        <Trash2 />
      </button>
    </div>
  );
}
