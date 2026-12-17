import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

// The same app is built twice from the same source (see src/shotline.js on the site):
//   default mode -> dist/         served at /admin/shotline/ for a logged-in admin
//   --mode public -> dist-public/ served to everyone at /shot-line/app/
// `npm run build` builds both. Rebuild after changing this app and keep both folders with the site.
// shot-engine is the one shared module in /public, not a copy.
const ADMIN_BASE = "/admin/shotline/";
const PUBLIC_BASE = "/shot-line/app/";

// manifest.webmanifest and sw.js in public/ are written for the admin path. Point the public build's
// copies at its own path so the installed app and its offline cache stay on /shot-line/app/.
function rebase(base: string, outDir: string): Plugin {
  return {
    name: "shotline-rebase",
    apply: "build",
    closeBundle() {
      if (base === ADMIN_BASE) return;
      const from = ADMIN_BASE.slice(0, -1), to = base.slice(0, -1);
      for (const name of ["manifest.webmanifest", "sw.js"]) {
        const file = path.join(outDir, name);
        fs.writeFileSync(file, fs.readFileSync(file, "utf8").split(from).join(to));
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isPublic = mode === "public";
  const base = isPublic ? PUBLIC_BASE : ADMIN_BASE;
  const outDir = path.resolve(root, isPublic ? "dist-public" : "dist");
  return {
    base,
    plugins: [react(), rebase(base, outDir)],
    build: { outDir, emptyOutDir: true },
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
  };
});
