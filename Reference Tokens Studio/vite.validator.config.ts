import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
export default defineConfig({
  ssr: { noExternal: true },
  build: {
    ssr: "scripts/validate-workspace.ts",
    outDir: "dist-tools",
    minify: false,
    rollupOptions: {
      output: {
        entryFileNames: "validate-workspace.mjs",
        banner:
          "/* Includes Culori\n" +
          readFileSync(new URL("./node_modules/culori/LICENSE", import.meta.url), "utf8") +
          "\n*/",
      },
    },
  },
});
