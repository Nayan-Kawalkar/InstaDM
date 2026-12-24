import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist", emptyOutDir: true },
  // `npm run local` serves the API on 3000 while Vite serves the dashboard.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
