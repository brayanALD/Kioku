# Guía del proyecto

Lector de cómics y manga de escritorio, local y rápido. Rust + Tauri 2 en el motor;
React + TypeScript en la interfaz. El nombre "Lector de Cómics" es provisional.

La persona dueña del proyecto está aprendiendo Rust: explica los conceptos nuevos
de forma sencilla y en español.

## Estructura

| Ruta | Responsabilidad |
|---|---|
| `crates/core` | Modelos y reglas puras. No depende de Tauri ni de la interfaz |
| `src-tauri` | Ventana y comandos. Solo conecta la interfaz con el motor |
| `ui` | Interfaz React. No contiene lógica de archivos |

Crates previstos; créalos cuando tengan código real, no antes:
`crates/formats` (un lector por formato), `crates/library` (SQLite) y
`crates/imaging` (miniaturas y caché).

## Reglas de arquitectura

- Las dependencias van hacia dentro: `ui` → `src-tauri` → `crates/*` → `core`.
- Cada formato implementa un trait común; añadir uno no debe cambiar los demás.
- Nunca cargues todas las páginas en memoria. Las cachés tienen un límite.
- El trabajo pesado no se ejecuta en el hilo de la ventana.

## Seguridad de archivos

- Los cómics originales se abren en solo lectura. Nunca se modifican.
- Un archivo dañado produce un error claro, no un cierre: sin `unwrap()` sobre datos externos.
- Valida las rutas internas y limita tamaño y número de entradas al descomprimir.
- La lectura es local. No envíes archivos ni metadatos a Internet.
- Concede a la ventana solo los permisos de Tauri que necesite.

## Convenciones

- Código e identificadores en inglés; interfaz y documentación en español.
- Versiones estables y dependencias justificadas. Conserva los archivos `lock`.
- Sin botones decorativos ni datos simulados presentados como funciones terminadas.
- No sobrescribas código funcional ni hagas cambios destructivos sin autorización.

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm install` | Instala las dependencias de la interfaz |
| `pnpm app` | Abre la aplicación en modo desarrollo |
| `pnpm app:build` | Genera el ejecutable y el instalador |
| `cargo test --workspace` | Ejecuta las pruebas de Rust |
| `cargo clippy --workspace --all-targets -- -D warnings` | Busca errores comunes |
| `cargo fmt --all --check` | Comprueba el formato |
| `pnpm build:ui` | Comprueba los tipos y compila la interfaz |

Los cuatro últimos deben pasar antes de cada commit. Los cambios visibles se
comprueban además en la ventana real.

## Commits

- Uno por cada cambio importante, pequeño y funcional. Mensajes en español:
  `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.
- El autor es la identidad de Git ya configurada. Si Claude participó, el mensaje
  termina con su línea `Co-Authored-By`. No atribuyas commits a quien no participó.
- No subas a GitHub (`push`) sin que se pida.
