import type { Messages } from "..";
import { common } from "./common";
import { library } from "./library";
import { reader } from "./reader";
import { settings } from "./settings";
import { welcome } from "./welcome";

/** Textos en inglés. Si falta alguno, no compila. */
export const en: Messages = { common, library, reader, settings, welcome };
