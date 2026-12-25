import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  plugins: [react()],
  clearScreen: false,
  // Tauri espera siempre este puerto (ver devUrl en tauri.conf.json).
  server: { port: 1420, strictPort: true },
  // Sin recursos incrustados: la política de seguridad no permite "data:".
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    // Se lee del disco, no de Internet: partirlo no ahorra nada.
    chunkSizeWarningLimit: 800,
    // Primeros motores con light-dark(). Con otros más antiguos se sustituye por
    // una versión que ignora el tema elegido en la aplicación.
    cssTarget: ["chrome123", "safari17.5"],
  },
});
