import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { reportPdfPlugin } from "./scripts/report-pdf-vite-plugin";

export default defineConfig(({ mode }) => ({
  plugins: [react(), reportPdfPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: mode === "platform" ? "dist-platform" : "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
}));
