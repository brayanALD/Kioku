# Kioku

Lector de cómics y manga para escritorio, hecho con Rust, Tauri 2 y React.
Kioku significa "memoria" en japonés: la aplicación recordará dónde quedó cada lectura.

**Estado:** biblioteca y lector de archivos CBZ/ZIP. Importa carpetas completas,
muestra portadas y recuerda la última página aunque muevas el archivo (vuelve a
importar su nueva carpeta). Aún no hay modo manga, zoom, búsqueda ni otros formatos.

Kioku no copia, mueve ni modifica tus cómics. "Quitar de la biblioteca" solo
elimina la ficha y su progreso.

## Controles del lector

| Control | Acción |
|---|---|
| Flechas, AvPág/RePág, rueda | Cambiar de página |
| Espacio / Mayús + Espacio | Siguiente / anterior |
| Clic en la mitad derecha / izquierda | Siguiente / anterior |
| Inicio / Fin | Primera / última página |
| Escape | Volver a la biblioteca |

## Desarrollo en Windows

Requisitos: Rust estable, Node.js, pnpm y Microsoft C++ Build Tools.

```powershell
pnpm install
pnpm app
```

La arquitectura y las reglas de trabajo están en [AGENTS.md](AGENTS.md).
