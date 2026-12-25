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
import { t } from "../../i18n";
import { NameDialog } from "../NameDialog";
import { plain } from "../places";
import { contentName, contentOf, type Item, type Shelf } from "./content";
import { CELL_RANGE, DEFAULTS, GAP_RANGE, putTile, removeTile, stepTile, targetKey } from "./layout";
import type { Layouts } from "./useLayouts";

const SIZES = [
  ["small", Square],
  ["medium", RectangleHorizontal],
  ["portrait", RectangleVertical],
  ["tall", StretchVertical],
  ["wide", StretchHorizontal],
  ["large", Maximize2],
] as const satisfies readonly (readonly [TileSize, LucideIcon])[];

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
  const { common } = t;
  const text = t.library.bento;

  return (
    <aside className="sidebar surface organizer" aria-label={common.organize}>
      <div>
        <h1>{common.organize}</h1>
        <p>{text.intro}</p>
      </div>

      <div className="sidebar-scroll">
        <section>
          <h2>{text.layouts}</h2>
          <button className="nav-item" aria-current={id === null || undefined} onClick={() => layouts.choose(null)}>
            <strong>{text.automatic}</strong>
          </button>
          {id === null && layouts.changed && <p>{text.savedAsNew}</p>}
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
              <p>{text.deleteAsk(name)}</p>
              <button
                className="button danger"
                onClick={() => {
                  setDeleting(false);
                  layouts.remove().catch(onError);
                }}
              >
                {common.delete}
              </button>
              <button className="button" autoFocus onClick={() => setDeleting(false)}>
                {common.cancel}
              </button>
            </div>
          ) : (
            <div className="organizer-actions">
              <button className="button" onClick={() => setNaming("new")}>
                <Save />
                {text.saveAs}
              </button>
              {name !== undefined && (
                <>
                  <button
                    className="button icon-only"
                    aria-label={text.renameLayout}
                    title={text.renameLayout}
                    onClick={() => setNaming("rename")}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="button icon-only"
                    aria-label={text.deleteLayout}
                    title={text.deleteLayout}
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
          label={text.cell}
          value={view.cell}
          range={CELL_RANGE}
          step={10}
          unit="px"
          onChange={(cell) => edit((current) => ({ ...current, cell }))}
        />
        <Slider
          label={text.gap}
          value={view.gap}
          range={GAP_RANGE}
          step={2}
          unit="px"
          onChange={(gap) => edit((current) => ({ ...current, gap }))}
        />
        <Switch
          label={text.dense}
          checked={view.dense}
          onChange={(dense) => edit((current) => ({ ...current, dense }))}
        />
        <Switch
          label={text.showRest}
          hint={text.showRestHint}
          checked={view.showRest}
          onChange={(showRest) => edit((current) => ({ ...current, showRest }))}
        />
      </div>

      <div className="sidebar-foot">
        <button className="button" disabled={layout === null} onClick={layouts.restore}>
          <RotateCcw />
          {text.restore}
        </button>
        <div className="organizer-actions">
          <button
            className="button"
            onClick={() => {
              layouts.discard();
              onClose();
            }}
          >
            {layouts.changed ? text.discard : text.leave}
          </button>
          <button
            className="button primary"
            disabled={!layouts.changed}
            onClick={() => layouts.apply().then(onClose, onError)}
          >
            <Check />
            {text.done}
          </button>
        </div>
      </div>

      {naming && (
        <NameDialog
          title={naming === "new" ? text.saveLayout : text.renameLayout}
          initial={naming === "new" ? "" : (name ?? "")}
          action={common.save}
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
      const name = content ? contentName(content) : t.library.sidebar.continueReading;
      return { target, name, text: plain(name) };
    });
  }, [shelf]);
  const text = t.library.bento;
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
      <h2>{text.addTile}</h2>
      <label className="search">
        <Search />
        <input
          type="search"
          placeholder={text.searchName}
          aria-label={text.searchTile}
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
      {words.length > 0 && matches.length === 0 && <p>{text.noNewName}</p>}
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
  const text = t.library.bento;
  if (!selected || !tile) {
    return (
      <div className="surface tile-toolbar" role="toolbar" aria-label={text.chosen}>
        <strong>{text.choose}</strong>
      </div>
    );
  }
  const placed = layouts.layout?.tiles.some(({ target }) => targetKey(target) === selected.key) ?? selected.placed;
  const change = (tiles: (current: Tile[]) => Tile[]) =>
    layouts.edit((layout) => ({ ...layout, tiles: tiles(layout.tiles) }));
  return (
    <div className="surface tile-toolbar" role="toolbar" aria-label={text.chosen}>
      <strong>{selected.key === "continue" ? t.library.sidebar.continueReading : contentName(selected.content)}</strong>
      <Menu
        icon={Scaling}
        label={text.sizes[tile.size]}
        title={text.size}
        items={SIZES.map(([size, icon]) => ({
          icon,
          label: text.sizes[size],
          checked: size === tile.size,
          onSelect: () => change((tiles) => putTile(tiles, { ...tile, size })),
        }))}
      />
      <button
        className="button icon-only"
        aria-label={text.moveBefore}
        title={text.moveBefore}
        onClick={() => change((tiles) => stepTile(tiles, tile, -1))}
      >
        <ArrowLeft />
      </button>
      <button
        className="button icon-only"
        aria-label={text.moveAfter}
        title={text.moveAfter}
        onClick={() => change((tiles) => stepTile(tiles, tile, 1))}
      >
        <ArrowRight />
      </button>
      <button
        className="button icon-only"
        aria-label={text.feature}
        title={text.feature}
        aria-pressed={tile.featured}
        onClick={() => change((tiles) => putTile(tiles, { ...tile, featured: !tile.featured }))}
      >
        <Pin />
      </button>
      <button
        className="button icon-only"
        aria-label={text.removeTile}
        title={placed ? text.removeTile : text.removeTileRest}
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
