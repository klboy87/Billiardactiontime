import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
// Served by the site at /admin/shotline/ (see src/shotline.js). Rebuild dist/ after changing this app.
// shot-engine is the one shared module in /public, not a copy.
export default defineConfig({
  base: "/admin/shotline/",
  plugins: [react()],
  resolve: {
    alias: { "shot-engine": path.resolve(root, "../public/shot-engine.js") },
  },
  server: {
    host: "0.0.0.0",
    port: 8734,
    strictPort: true,
    fs: { allow: [path.resolve(root, "..")] },
  },
  preview: { host: "0.0.0.0", port: 8734, strictPort: true },
});
