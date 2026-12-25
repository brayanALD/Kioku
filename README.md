# Kioku

A fast, private comic and manga reader for the desktop. No ads, no account, no Internet connection.

*Kioku* means "memory" in Japanese: it remembers where you left every story.

![The Bento view of the library, with tiles of several sizes](docs/screenshots/bento.jpg)

## Features

- **Formats:** CBZ/ZIP, CBR/RAR, CB7/7Z, CBT, PDF and folders of images (JPG, PNG, GIF, WEBP and AVIF).
- **Library:** covers, search that forgives typos, combinable filters, series, authors, publishers,
  genres, favorites, your own collections and recently read comics.
- **Bento:** a board with tiles in six sizes that you arrange as you like. There is also a grid, a list
  and a shelf with the volumes standing on their spines.
- **Comics culture:** optional tiles among your comics about creators, works, publishers and movements
  from around the world. They ship with the app and are written in our own words.
- **Reader:** one page, two pages, a book you leaf through or a vertical strip for webtoons, with manga
  mode, zoom, magnifier, panel by panel reading, thumbnails, bookmarks and configurable shortcuts.
- **Book view:** leaves that bend as you drag them, seven lights, four tables and adjustable paper.
- **Appearance:** Dark, Light, Dark glass and Light glass themes, with an accent color, an editable
  color background and adjustable button relief.
- **Languages:** English and Spanish. Kioku follows your system and you can change it in Settings.
- **Safe:** it checks your folders for new comics when you ask, tells you about missing files without
  deleting anything, and saves backups of your progress.
- **Private:** it never connects to the Internet, and never copies, moves or modifies your comics.

| Reader | Shelf |
|---|---|
| ![A comic open in the book view](docs/screenshots/book.jpg) | ![The shelf view, with volumes on their spines](docs/screenshots/shelf.jpg) |

The comics in these pictures are made up: they were drawn for the screenshots.

## Status

Kioku is under active development and has been tested on Windows 10 and 11 (64-bit). It is designed for
macOS and Linux too, but it has not been tested there yet. See the [changelog](CHANGELOG.md) (in
Spanish) for what is new.

## Installing on Windows

1. Download `Kioku_x.y.z_x64-setup.exe` from the **Releases** section of this repository.
2. Open it. It has no paid digital signature, so Windows may say "Windows protected your PC". Choose
   **More info → Run anyway**.
3. Follow the steps. It installs for your user only and does not ask for administrator permission.

To check that the download is genuine, compare this result with `SHA256SUMS.txt`:

```powershell
Get-FileHash .\Kioku_*_x64-setup.exe
```

Kioku offers to open `.cbz`, `.cbr`, `.cb7` and `.cbt` files with a double click. PDF and ZIP files keep
their usual program; use "Open with" for those.

**Updating:** install the new version over the old one. Your library and progress are kept, and Kioku
saves a copy of the previous library whenever it needs to change its format.

**Uninstalling:** from Settings → Apps. Your comics are not touched. The library is kept in case you come
back, unless you choose to delete the data.

## Using Kioku

The first time you open it, Kioku offers a short tutorial. You can see it again in **Settings → General**.

- **Importing:** choose a folder, or drag it onto the window. Kioku looks in its subfolders too. The files
  stay where they are.
- **Information:** the series, volume and number come from the file name and its folders; the author,
  publisher and genre, from `ComicInfo.xml` when the comic includes it. You can correct them in Details:
  the file does not change.
- **Reading direction:** each comic keeps its own. If a comic looks like manga, Kioku suggests reading it
  right to left, but never decides for you.
- **Backups:** **Settings → Folders and backups** saves your progress, bookmarks, collections, corrections,
  Bento and settings to a file. The comics are not included. The backup does contain the names and folders of
  your comics: keep that in mind if you share it.

Password-protected files and RAR archives split into several parts cannot be read.

### Main shortcuts

| Action | Key or mouse |
|---|---|
| Turn the page | `←` `→`, `Page Up` `Page Down`, wheel, or click the sides |
| Show or hide the controls | Click the middle |
| First or last page | `Home`, `End` |
| Zoom | `+`, `-`, `0`, or `Ctrl` + wheel |
| Magnifier | Hold `Z` |
| Two pages, book, vertical | `D`, `L`, `W` |
| Manga mode | `M` |
| Panel by panel | `V` or right-click |
| Bookmark | `B` |
| Full screen | `F` or `F11` |
| Search the library, or the text of a PDF | `Ctrl + F` |
| Back and forward | `Alt + ←`, `Alt + →` |
| Close, or go up a level | `Esc` |

The full list is in **Settings → Shortcuts**, where the reader's keys can be changed.

## Built with

- [Rust](https://www.rust-lang.org) for the engine: archives, PDF, images and library.
- [Tauri 2](https://tauri.app) for the window.
- [React 19](https://react.dev) and [TypeScript](https://www.typescriptlang.org) for the interface, bundled
  with [Vite](https://vite.dev). The book view is drawn with WebGL2.
- [SQLite](https://sqlite.org) for the library.

## Building from source

You need:

- Windows 10 or 11 (64-bit) with the
  [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/).
- [Rust](https://rustup.rs), stable, version 1.101 or later.
- [Node.js](https://nodejs.org) 24 and [pnpm](https://pnpm.io).

Install the dependencies:

```powershell
pnpm install
```

Run the app in development mode:

```powershell
pnpm app
```

Build the program and its installer, which ends up in `target/release/bundle/nsis`:

```powershell
pnpm app:build
```

### Checks

| Command | What it does |
|---|---|
| `pnpm build:ui` | Checks the types and builds the interface |
| `pnpm test:ui` | Runs the interface tests |
| `cargo test --workspace` | Runs the Rust tests |
| `cargo clippy --workspace --all-targets -- -D warnings` | Looks for common mistakes |
| `cargo fmt --all --check` | Checks the formatting |

## Project structure

| Path | What it holds |
|---|---|
| `crates/core` | Models, rules and messages, with no dependency on Tauri |
| `crates/formats` | One reader per format. PDFs are read in a separate process with limited memory |
| `crates/imaging` | Turns pages into covers and thumbnails |
| `crates/library` | Library, progress and backups in SQLite |
| `src-tauri` | Window, commands, and the protocol that serves pages and covers |
| `ui/src/library` | Library: grid, list, Bento board, shelf and culture tiles |
| `ui/src/reader` | Reader: flat views, vertical strip and book |
| `ui/src/settings`, `ui/src/theme` | Settings and the four themes |
| `ui/src/i18n` | Interface texts, one folder per language |
| `scripts` | Maintenance tasks |

The code and its identifiers are in English; comments and internal documents are in Spanish. The
architecture rules are in [AGENTS.md](AGENTS.md), and the steps to publish a version in
[docs/PUBLICAR.md](docs/PUBLICAR.md).

### Adding a language

1. Copy `ui/src/i18n/en` and `ui/src/library/culture/en.ts`, translate them, and add the language to
   `LANGUAGES` in `ui/src/i18n/index.ts`.
2. Add the language to `crates/core/src/messages.rs`, which holds the engine's messages.

The compiler points out anything left untranslated.

## License

Kioku is released under the [MIT license](LICENSE). The licenses of the libraries it includes are in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

Characters, series and publishers mentioned in the app belong to their respective owners. Kioku is not
affiliated with any of them.
