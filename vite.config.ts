/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ["pdfjs-dist", "tesseract.js"] },
  build: {
    // Tesseract appends the language filename to langPath. Keep that basename intact.
    rollupOptions: { output: {
      assetFileNames: asset => asset.names.includes("eng.traineddata.gz") ? "ocr/[name][extname]" : "assets/[name]-[hash][extname]",
    } },
  },
  server: { port: 5000, strictPort: true },
  preview: { port: 5000, strictPort: true },
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
