# Kioku

Lector de cómics y manga para escritorio, hecho con Rust, Tauri 2 y React.
Kioku significa "memoria" en japonés: la aplicación recordará dónde quedó cada lectura.

**Estado:** biblioteca y lector de archivos CBZ/ZIP, CBR/RAR, CB7/7Z, CBT y PDF, y de
carpetas de imágenes. Importa carpetas completas,
muestra portadas y recuerda la última página aunque muevas el archivo (vuelve a
importar su nueva carpeta). El lector tiene modo manga, doble página,
zoom, pantalla completa, miniaturas y marcadores.

Una carpeta cuenta como cómic si contiene al menos tres imágenes, son mayoría entre
sus archivos y no hay otros cómics en ella. Cada subcarpeta se valora por separado.

Kioku deduce la serie, el volumen y el número por el nombre del archivo y sus carpetas,
y lee el autor, la editorial y el género de `ComicInfo.xml` si el cómic lo incluye.
Puedes corregirlos en Detalles; el archivo no cambia.

La biblioteca se puede buscar (`Ctrl+F`, sin importar acentos), ver por series, autores,
editoriales o géneros, y organizar con favoritos y colecciones propias.

Kioku no copia, mueve ni modifica tus cómics. "Quitar de la biblioteca" solo
elimina su ficha: progreso, marcadores, datos corregidos y colecciones.

## Controles del lector

| Acción | Tecla o ratón |
|---|---|
| Pasar página | `←` `→`, `Re Pág` `Av Pág`, rueda o clic a cada lado |
| Bajar por la página y avanzar | `Espacio` (`Mayús + Espacio` para volver) |
| Primera o última página | `Inicio`, `Fin` |
| Zoom | `+`, `-`, `0`, o `Ctrl` + rueda. Arrastra para moverte |
| Cambiar el ajuste de página | `A` |
| Una o dos páginas | `D` |
| Modo manga | `M` |
| Poner o quitar marcador | `B` |
| Panel de páginas | `P` |
| Pantalla completa | `F` o `F11` |
| Cerrar el panel, salir de pantalla completa o volver a la biblioteca | `Esc` |

Al pasar página hay una transición breve si el equipo tiene activadas las animaciones;
se puede cambiar en Ajustes. En modo manga, `←` avanza. Las teclas se cambian en Ajustes → Atajos.

## Desarrollo en Windows

Requisitos: Rust estable, Node.js, pnpm y Microsoft C++ Build Tools.

```powershell
pnpm install
pnpm app
```

La arquitectura y las reglas de trabajo están en [AGENTS.md](AGENTS.md).
