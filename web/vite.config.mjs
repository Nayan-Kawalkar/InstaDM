import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// The site is in English, but react-aria brings its labels in 30 more languages.
const englishOnly = {
  name: "english-only",
  enforce: "pre",
  load: (id) => (/[\\/]react-(aria|stately|aria-components)[\\/]dist[\\/]private[\\/]intl[\\/].+[\\/](?!en-US)[a-z]{2}-[A-Z]{2}\.mjs$/.test(id) ? 'export { default } from "./en-US.mjs";' : null),
};

// The browser fetches the fonts and the dashboard along with the first script, not after it.
const preload = {
  name: "preload",
  transformIndexHtml: { order: "post", handler: (_, { bundle = {} }) => Object.keys(bundle).flatMap((file) => {
    if (/geist-latin-wght-normal.*\.woff2$|bricolage-grotesque-latin-opsz-normal.*\.woff2$/.test(file)) return { tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: "/" + file, crossorigin: true }, injectTo: "head" };
    if (/Shell-.*\.js$/.test(file)) return { tag: "link", attrs: { rel: "modulepreload", href: "/" + file, crossorigin: true }, injectTo: "head" };
    return [];
  }) },
};

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [englishOnly, preload, react(), tailwindcss()],
  build: { outDir: "../dist", emptyOutDir: true },
  // `npm run local` serves the API on 3000 while Vite serves the dashboard.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
