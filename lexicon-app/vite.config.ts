import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The lexicon Worker serves the build at its root, beside its API at /v1, and a preview's
// skolia Worker passes it through at /api/lexicon/, so its paths are relative (base) and the
// API is found from where the page is. The dev server forwards /v1 to the lexicon under
// wrangler dev (just dev-api), through skolia's /api/lexicon/.
// To read staging's lexicon: LEXICON_API=https://lexicon-staging.skolia.io pnpm dev
export default defineConfig({
  base: "./",
  plugins: [svelte()],
  server: {
    proxy: { "/v1": { target: process.env.LEXICON_API ?? "http://127.0.0.1:8787/api/lexicon", changeOrigin: true } },
  },
});
