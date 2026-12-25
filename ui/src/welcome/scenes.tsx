// Dibujos del tutorial. Se hacen con los colores del tema: no hay imágenes que cargar.
import {
  BookCopy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  Globe,
  Keyboard,
  Layers,
  MoveLeft,
  MoveRight,
  MousePointerClick,
  Palette,
  PenTool,
  Plus,
  Search,
  Building2,
  Folder,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { t } from "../i18n";

/** Portada inventada. `hue` la aparta del color de acento, en grados. */
const Cover = ({ hue, className = "" }: { hue: number; className?: string }) => (
  <i className={`scene-cover ${className}`} style={{ "--hue": hue } as CSSProperties} />
);

const Row = ({ children, active = false }: { children: ReactNode; active?: boolean }) => (
  <span className="scene-row" data-active={active || undefined}>
    {children}
    <i />
  </span>
);

export const SCENES = {
  import: () => (
    <div className="scene-import">
      <span className="scene-folder">
        <FolderInput />
      </span>
      <MoveRight />
      <span className="scene-covers">
        {[0, 70, 160, 230].map((hue) => (
          <Cover key={hue} hue={hue} />
        ))}
      </span>
    </div>
  ),
  library: () => (
    <div className="scene-library">
      <span className="scene-bar">
        <Row active>
          <BookCopy />
        </Row>
        <Row>
          <Layers />
        </Row>
        <Row>
          <PenTool />
        </Row>
        <Row>
          <Building2 />
        </Row>
      </span>
      <span className="scene-grid">
        {[0, 30, 70, 120, 160, 200, 250, 300].map((hue) => (
          <Cover key={hue} hue={hue} />
        ))}
      </span>
    </div>
  ),
  collections: () => (
    <div className="scene-collections scene-bar">
      <span className="scene-row" data-active>
        <Folder />
        <b>{t.welcome.scene.collection}</b>
        <ChevronDown />
      </span>
      <span className="scene-branch">
        {[0, 1, 2].map((index) => (
          <span key={index} className="scene-row">
            <i />
            {index === 0 && <em />}
          </span>
        ))}
      </span>
      <span className="scene-row">
        <Plus />
        <i />
      </span>
    </div>
  ),
  bento: () => (
    <div className="scene-bento">
      {[0, 70, 120, 200, 260, 310].map((hue) => (
        <Cover key={hue} hue={hue} />
      ))}
    </div>
  ),
  search: () => (
    <div className="scene-search">
      <span className="scene-box">
        <Search />
        <b>{t.welcome.scene.search}</b>
      </span>
      <span className="scene-chips">
        <b data-active>{t.welcome.scene.unread}</b>
        <b>{t.welcome.scene.reading}</b>
        <b>PDF</b>
      </span>
      <span className="scene-covers">
        <Cover hue={200} />
        <Cover hue={40} className="faded" />
        <Cover hue={120} className="faded" />
      </span>
    </div>
  ),
  reader: () => (
    <div className="scene-reader">
      <ChevronLeft />
      <span className="scene-page">
        <i />
        <i />
        <i />
        <i />
        <MousePointerClick />
      </span>
      <ChevronRight />
    </div>
  ),
  direction: () => (
    <div className="scene-direction">
      <span>
        <Cover hue={200} />
        <MoveRight />
        <b>{t.common.western}</b>
      </span>
      <span>
        <Cover hue={0} />
        <MoveLeft />
        <b>{t.common.manga}</b>
      </span>
    </div>
  ),
  settings: () => (
    <div className="scene-settings">
      <span className="scene-themes">
        {(["dark", "light", "glass-dark", "glass-light"] as const).map((theme) => (
          <i key={theme} data-theme={theme} />
        ))}
      </span>
      <span className="scene-icons">
        <Palette />
        <Globe />
        <Keyboard />
      </span>
    </div>
  ),
} satisfies Record<keyof typeof t.welcome.steps, () => ReactNode>;
