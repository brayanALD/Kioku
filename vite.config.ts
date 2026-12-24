import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  plugins: [react()],
  clearScreen: false,
  // Tauri espera siempre este puerto (ver devUrl en tauri.conf.json).
  server: { port: 1420, strictPort: true },
  // Sin recursos incrustados: la política de seguridad no permite "data:".
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
});
