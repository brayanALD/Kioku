import { ListChecks, SlidersHorizontal, Star, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { moveFocus, useInsideWindow } from "../controls/popup";
import type { Comic } from "../engine";
import { t } from "../i18n";
import {
  activeFilters,
  facetsOf,
  hasFilters,
  STATES,
  toggleFilter,
  withFilter,
  type Criterion,
  type Facet,
  type Filters,
  type Membership,
} from "./filters";
import { plain } from "./places";

interface Props {
  /** Cómics del lugar y de la búsqueda, sin filtrar. */
  comics: readonly Comic[];
  filters: Filters;
  membership: Membership;
  onChange: (filters: Filters) => void;
  /** En Favoritos, filtrar por favoritos no quita nada. */
  hideFavorite: boolean;
  onSelect: () => void;
}

/** Estado y favoritos a un clic; lo demás, en un panel. */
export function FilterBar({ comics, filters, membership, onChange, hideFavorite, onSelect }: Props) {
  const { states, favorites, inPanel } = useMemo(() => {
    const { state: _, favorite: _favorite, ...others } = filters;
    return {
      states: new Map(facetsOf(comics, filters, "state", membership).map((facet) => [facet.key, facet.count])),
      favorites: facetsOf(comics, filters, "favorite", membership)[0]?.count ?? 0,
      inPanel: activeFilters(comics, others, membership),
    };
  }, [comics, filters, membership]);
  const { common } = t;
  const texts = t.library.filters;
  return (
    <div className="filter-bar" role="group" aria-label={texts.title}>
      <button className="chip" aria-pressed={!filters.state} onClick={() => onChange(withFilter(filters, "state", []))}>
        {texts.all}
      </button>
      {STATES.map((key) => (
        <button
          key={key}
          className="chip"
          aria-pressed={filters.state?.includes(key) ?? false}
          onClick={() => onChange(toggleFilter(filters, "state", key))}
        >
          {texts.states[key]} <small>{states.get(key) ?? 0}</small>
        </button>
      ))}
      {!hideFavorite && (
        <button
          className="chip"
          title={common.favorites}
          aria-label={texts.favoritesCount(favorites)}
          aria-pressed={!!filters.favorite}
          onClick={() => onChange(toggleFilter(filters, "favorite", "yes"))}
        >
          <Star fill={filters.favorite ? "currentColor" : "none"} />
          <span className="chip-name">{common.favorites}</span> <small>{favorites}</small>
        </button>
      )}
      <FilterPanel comics={comics} filters={filters} membership={membership} onChange={onChange} count={inPanel.length} />
      {inPanel.map(({ criterion, key, name }) => (
        <button
          key={`${criterion}-${key}`}
          className="chip chosen"
          title={texts.removeOne(texts.criteria[criterion], name)}
          onClick={() => onChange(toggleFilter(filters, criterion, key))}
        >
          <span className="chip-name">{name}</span>
          <X />
        </button>
      ))}
      {hasFilters(filters) && (
        <button className="link" onClick={() => onChange({})}>
          {texts.clear}
        </button>
      )}
      <button
        className="chip last"
        aria-label={texts.select}
        title={texts.selectHint}
        onClick={onSelect}
      >
        <ListChecks />
        <span className="chip-name">{texts.select}</span>
      </button>
    </div>
  );
}

/** Archivo solo sale si falta alguno. */
const IN_PANEL: readonly Criterion[] = ["file", "format", "kind", "collection", "series", "author", "publisher", "genre"];
/** A partir de aquí la lista lleva su propia búsqueda. */
const LONG_LIST = 12;

type PanelProps = Pick<Props, "comics" | "filters" | "membership" | "onChange"> & { count: number };

function FilterPanel({ comics, filters, membership, onChange, count }: PanelProps) {
  const [open, setOpen] = useState(false);
  const [criterion, setCriterion] = useState<Criterion>("format");
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useInsideWindow(panel, open);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    // En la ventana y antes que nadie: aunque el foco esté fuera, Esc cierra solo el panel.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape, { capture: true });
    };
  }, [open]);

  const facets = useMemo(
    () => (open ? new Map(IN_PANEL.map((name) => [name, facetsOf(comics, filters, name, membership)])) : null),
    [open, comics, filters, membership],
  );
  const available = IN_PANEL.filter((name) => (facets?.get(name)?.length ?? 0) > 0);
  const current = available.includes(criterion) ? criterion : available[0];
  const texts = t.library.filters;
  return (
    <div ref={root} className="menu">
      <button
        className="chip"
        aria-expanded={open}
        aria-label={count > 0 ? texts.moreCount(count) : texts.more}
        title={texts.more}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal />
        <span className="chip-name">{texts.more}</span>
        {count > 0 && <small className="chip-count">{count}</small>}
      </button>
      {open && (
        <div ref={panel} className="filter-panel" role="dialog" aria-label={texts.more}>
          <div className="filter-criteria" role="group" aria-label={texts.criterion} onKeyDown={moveFocus}>
            {available.map((name) => (
              <button key={name} aria-pressed={name === current} onClick={() => setCriterion(name)}>
                {texts.criteria[name]}
                {(filters[name]?.length ?? 0) > 0 && <small className="chip-count">{filters[name]?.length}</small>}
              </button>
            ))}
          </div>
          {current ? (
            <FacetList
              key={current}
              facets={facets?.get(current) ?? []}
              onToggle={(key) => onChange(toggleFilter(filters, current, key))}
            />
          ) : (
            <p>{texts.nothingElse}</p>
          )}
        </div>
      )}
    </div>
  );
}

function FacetList({ facets, onToggle }: { facets: Facet[]; onToggle: (key: string) => void }) {
  const [text, setText] = useState("");
  const wanted = plain(text);
  const visible = facets.filter(({ name }) => plain(name).includes(wanted));
  return (
    <div className="facets">
      {facets.length > LONG_LIST && (
        <input
          className="field"
          type="search"
          placeholder={t.library.filters.searchList}
          aria-label={t.library.filters.searchList}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
      <div className="facet-list">
        {visible.map(({ key, name, count, chosen }) => (
          <label key={key} className="facet">
            <input type="checkbox" checked={chosen} onChange={() => onToggle(key)} />
            <span>{name}</span>
            <small>{count}</small>
          </label>
        ))}
        {visible.length === 0 && <p>{t.library.filters.noName}</p>}
      </div>
    </div>
  );
}
