import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Download,
  FilePlus,
  FolderInput,
  FolderSync,
  Move,
  Search,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Choice } from "../controls/Choice";
import { Menu } from "../controls/Menu";
import type { ImportTask } from "./useImporter";
import { VIEW_OPTIONS, type LibraryView } from "./views";

interface Props {
  title: string;
  /** Lugar que contiene al que se ve, como Series. */
  parent?: { name: string; onOpen: () => void };
  canStep: (step: -1 | 1) => boolean;
  onStep: (step: -1 | 1) => void;
  /** Con la biblioteca vacía solo quedan el título y la navegación. */
  tools: {
    searchBox: RefObject<HTMLInputElement | null>;
    query: string;
    onQuery: (query: string) => void;
    view: LibraryView;
    onView: (view: LibraryView) => void;
    onOrganize?: () => void;
    importing: boolean;
    onImport: (task: ImportTask) => void;
  } | null;
}

/** Cabecera de la biblioteca. Ocupa siempre una fila; con poco sitio, sus textos ceden. */
export function Toolbar({ title, parent, canStep, onStep, tools }: Props) {
  return (
    <header className="toolbar">
      <div className="toolbar-steps" role="group" aria-label="Historial">
        <Step step={-1} name="Atrás" keys="Alt + ←" enabled={canStep(-1)} onStep={onStep}>
          <ArrowLeft />
        </Step>
        <Step step={1} name="Adelante" keys="Alt + →" enabled={canStep(1)} onStep={onStep}>
          <ArrowRight />
        </Step>
      </div>
      <div className="toolbar-title">
        {parent && (
          <>
            <button className="link" onClick={parent.onOpen}>
              {parent.name}
            </button>
            <ChevronRight aria-hidden="true" />
          </>
        )}
        <h1 title={title}>{title}</h1>
      </div>
      {tools && (
        <>
          <label className="search">
            <Search />
            <input
              ref={tools.searchBox}
              type="search"
              placeholder="Buscar"
              title="Buscar (Ctrl + F)"
              aria-label={`Buscar en ${title}`}
              value={tools.query}
              onChange={(event) => tools.onQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                if (tools.query) tools.onQuery("");
                else event.currentTarget.blur();
              }}
            />
            {tools.query === "" && <kbd aria-hidden="true">Ctrl + F</kbd>}
          </label>
          <Choice label="Vista" value={tools.view} options={VIEW_OPTIONS} onChange={tools.onView} />
          {tools.onOrganize && (
            <button className="button toolbar-action" title="Organizar" onClick={tools.onOrganize}>
              <Move />
              <span>Organizar</span>
            </button>
          )}
          <Menu
            className="toolbar-action"
            icon={Download}
            label="Importar"
            primary
            disabled={tools.importing}
            items={[
              { icon: FolderInput, label: "Importar carpeta", onSelect: () => tools.onImport("folder") },
              { icon: FilePlus, label: "Importar archivos", onSelect: () => tools.onImport("files") },
              { icon: FolderSync, label: "Buscar novedades", onSelect: () => tools.onImport("review") },
            ]}
          />
        </>
      )}
    </header>
  );
}

interface StepProps {
  step: -1 | 1;
  name: string;
  keys: string;
  enabled: boolean;
  onStep: (step: -1 | 1) => void;
  children: ReactNode;
}

function Step({ step, name, keys, enabled, onStep, children }: StepProps) {
  return (
    <button
      className="button icon-only"
      aria-label={name}
      title={`${name} (${keys})`}
      disabled={!enabled}
      onClick={() => onStep(step)}
    >
      {children}
    </button>
  );
}
