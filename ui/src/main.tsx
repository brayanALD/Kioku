import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/m-plus-rounded-1c/latin-700.css";
import "./styles/themes.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/library.css";
import "./styles/comics.css";
import "./styles/bento.css";
import "./styles/shelf.css";
import "./styles/settings.css";
import "./styles/reader.css";
import { startSettings } from "./settings/store";

startSettings();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
