# Kioku

Lector de cómics y manga para escritorio, hecho con Rust, Tauri 2 y React.
Kioku significa "memoria" en japonés: la aplicación recordará dónde quedó cada lectura.

**Estado:** primer lector. Abre archivos CBZ/ZIP y recuerda la última página.
Aún no hay biblioteca, modo manga, zoom ni otros formatos.

| Control | Acción |
|---|---|
| Flechas, AvPág/RePág, rueda | Cambiar de página |
| Espacio / Mayús + Espacio | Siguiente / anterior |
| Clic en la mitad derecha / izquierda | Siguiente / anterior |
| Inicio / Fin | Primera / última página |
| Escape | Volver al inicio |

## Desarrollo en Windows

Requisitos: Rust estable, Node.js, pnpm y Microsoft C++ Build Tools.

```powershell
pnpm install
pnpm app
```

La arquitectura y las reglas de trabajo están en [AGENTS.md](AGENTS.md).
