import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import { resolve } from "path";
import { assertBundleCoversPreviewFixtures, readResultSchemaVersions } from "./scripts/read-result-schema-versions.mjs";

const PRODUCTION_ORIGIN = "https://benchbox.dev";
const siteOrigin = (process.env.SITE_ORIGIN ?? PRODUCTION_ORIGIN).replace(/\/+$/, "");
const resultSchemaVersions = readResultSchemaVersions();
if (process.env.VITEST) {
  assertBundleCoversPreviewFixtures(resultSchemaVersions);
}

export default defineConfig({
  plugins: [
    preact(),
    {
      name: "benchbox-site-origin",
      transformIndexHtml: (html) => html.split(PRODUCTION_ORIGIN).join(siteOrigin),
    },
  ],

  define: {
    "import.meta.env.SITE_ORIGIN": JSON.stringify(siteOrigin),
    __RESULT_SCHEMA_VERSIONS__: JSON.stringify(resultSchemaVersions),
  },

  base: "/results/",

  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },

  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        manualChunks: {
          duckdb: ["@duckdb/duckdb-wasm"],
        },
        assetFileNames: (asset) => (/^duckdb-.+\.(wasm|js)$/.test(asset.names[0] ?? "") ? "assets/[name][extname]" : "assets/[name]-[hash][extname]"),
      },
    },
  },

  optimizeDeps: {
    exclude: ["@duckdb/duckdb-wasm"],
  },

  server: {
    fs: {
      allow: ["..", resolve(__dirname, "..")],
    },
    headers: {
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Opener-Policy": "same-origin",
    },
  },

  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    exclude: ["node_modules/**", "dist/**", "e2e/**", "test-fixtures/**"],
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
});
