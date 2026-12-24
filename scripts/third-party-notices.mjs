// Reúne en THIRD-PARTY-NOTICES.txt las licencias de lo que se distribuye con Kioku.
// Se ejecuta con `pnpm notices` cuando cambian las dependencias.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const OUTPUT = "THIRD-PARTY-NOTICES.txt";
const LICENSE_FILE = /licen[cs]e|copying|copyright|notice|^ofl/i;
const MAX_DEPTH = 2;

/** Bibliotecas de Rust que acaban en el programa, no las que solo sirven para compilar. */
function rustPackages() {
  const text = execFileSync("cargo", ["metadata", "--format-version", "1", "--locked"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  const { packages, resolve } = JSON.parse(text);
  const byId = new Map(packages.map((item) => [item.id, item]));
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
  const pending = packages.filter((item) => item.name === "comic-app").map((item) => item.id);
  const found = new Set();
  while (pending.length > 0) {
    const id = pending.pop();
    if (found.has(id)) continue;
    found.add(id);
    for (const { pkg, dep_kinds: kinds } of nodes.get(id).deps) {
      if (kinds.some(({ kind }) => kind === null)) pending.push(pkg);
    }
  }
  return [...found]
    .map((id) => byId.get(id))
    .filter((item) => item.source !== null)
    .map((item) => ({
      name: item.name,
      version: item.version,
      license: item.license ?? "ver texto",
      url: item.repository,
      folder: dirname(item.manifest_path),
    }));
}

/** Bibliotecas de la interfaz, con las que ellas necesitan. */
function webPackages() {
  const found = new Map();
  function visit(name, from) {
    let folder = join(from, "node_modules", name);
    for (let base = from; !existsSync(folder) && dirname(base) !== base; ) {
      base = dirname(base);
      folder = join(base, "node_modules", name);
    }
    // pnpm usa enlaces: junto a la carpeta real están las bibliotecas que necesita.
    folder = realpathSync(folder);
    const info = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    if (found.has(name)) return;
    const url = typeof info.repository === "string" ? info.repository : info.repository?.url;
    found.set(name, { name, version: info.version, license: info.license, url, folder });
    for (const inner of Object.keys(info.dependencies ?? {})) visit(inner, folder);
  }
  const own = JSON.parse(readFileSync("package.json", "utf8"));
  for (const name of Object.keys(own.dependencies)) visit(name, process.cwd());
  return [...found.values()];
}

function licenseTexts(folder, depth = 0) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      const skip = ["node_modules", "target", "tests", "src"].includes(entry.name);
      return depth < MAX_DEPTH && !skip ? licenseTexts(path, depth + 1) : [];
    }
    const isText = !/\.(rs|js|ts|json|toml|html|css|map)$/i.test(entry.name);
    return LICENSE_FILE.test(entry.name) && isText ? [readFileSync(path, "utf8")] : [];
  });
}

const normalize = (text) => text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trim();
const label = ({ name, version }) => `${name} ${version}`;

const packages = [...rustPackages(), ...webPackages()].sort((a, b) => (label(a) < label(b) ? -1 : 1));
const texts = new Map();
const missing = [];
for (const item of packages) {
  const own = new Set(licenseTexts(item.folder).map(normalize));
  if (own.size === 0) missing.push(label(item));
  for (const text of own) texts.set(text, [...(texts.get(text) ?? []), label(item)]);
}

const line = "=".repeat(80);
const parts = [
  "Kioku incluye las siguientes bibliotecas, cada una con su propia licencia.",
  packages.map((item) => `- ${label(item)} (${item.license})${item.url ? ` ${item.url}` : ""}`).join("\n"),
  ...[...texts].map(([text, users]) => `${line}\n${users.join(", ")}\n${line}\n\n${text}`),
];
writeFileSync(OUTPUT, `${parts.join("\n\n")}\n`);
console.log(`${packages.length} bibliotecas, ${texts.size} textos distintos.`);
if (missing.length > 0) console.log(`Sin texto propio (se indica su licencia): ${missing.join(", ")}`);
