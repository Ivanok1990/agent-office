import { defineConfig } from "vite";

// Configuración recomendada por Tauri: puerto fijo y sin limpiar la consola.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/hook/**"] },
  },
  build: {
    target: "es2021",
    chunkSizeWarningLimit: 2000, // Phaser pesa ~1.2 MB; es normal
  },
});
