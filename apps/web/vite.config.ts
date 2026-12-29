import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { STATIC_ROUTE_META } from "./src/routes.ts";

const DEMO_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(DEMO_DIR, "../..");
const TEST_VECTORS_DIR = path.join(REPO_ROOT, "test-vectors");
const SPEC_VERSION = fs.readFileSync(path.join(REPO_ROOT, "version.txt"), "utf-8").trim();
const SPEC_VERSION_TAG = `v${SPEC_VERSION}`;

const PUBLISHED_VECTOR_FILES = [
  "codec.json",
  "coordinates.json",
  "geometry.json",
  "invalid.json",
  "neighbors.json",
  "verify.mjs",
  "generate.py",
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hexzoneSiteAssets(): Plugin {
  let outDir = path.join(DEMO_DIR, "dist");

  return {
    name: "hexzone-site-assets",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      return html
        .replaceAll("%HEXZONE_SPEC_VERSION_TAG%", SPEC_VERSION_TAG)
        .replaceAll("%HEXZONE_SPEC_VERSION%", SPEC_VERSION);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url ?? "").split("?")[0];
        const marker = "/test-vectors/";
        const idx = rawUrl.indexOf(marker);
        if (idx === -1) return next();

        const fileName = path.basename(rawUrl.slice(idx + marker.length));
        if (!PUBLISHED_VECTOR_FILES.includes(fileName)) return next();

        const filePath = path.join(TEST_VECTORS_DIR, fileName);
        if (!fs.existsSync(filePath)) return next();

        const contentType = fileName.endsWith(".json")
          ? "application/json; charset=utf-8"
          : fileName.endsWith(".mjs")
            ? "text/javascript; charset=utf-8"
            : "text/plain; charset=utf-8";
        res.setHeader("Content-Type", contentType);
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      const indexHtmlPath = path.join(outDir, "index.html");
      if (!fs.existsSync(indexHtmlPath)) return;

      const baseHtml = fs.readFileSync(indexHtmlPath, "utf-8");

      // Copy canonical test vector files into dist/test-vectors/
      const distVectorsDir = path.join(outDir, "test-vectors");
      fs.mkdirSync(distVectorsDir, { recursive: true });
      for (const fileName of PUBLISHED_VECTOR_FILES) {
        const src = path.join(TEST_VECTORS_DIR, fileName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(distVectorsDir, fileName));
        }
      }

      // GitHub Pages SPA fallback + disable Jekyll processing
      fs.writeFileSync(path.join(outDir, "404.html"), baseHtml, "utf-8");
      fs.writeFileSync(path.join(outDir, ".nojekyll"), "", "utf-8");

      // Pre-generate static route entry HTMLs so direct links work on any static host
      for (const meta of STATIC_ROUTE_META) {
        if (meta.path === "/") continue;
        const rel = meta.path.replace(/^\/+/, "");
        const targetDir = path.join(outDir, rel);
        fs.mkdirSync(targetDir, { recursive: true });
        const routeTitle = meta.title
          .replaceAll("v%HEXZONE_SPEC_VERSION%", SPEC_VERSION_TAG)
          .replaceAll("%HEXZONE_SPEC_VERSION%", SPEC_VERSION);
        const routeDescription = meta.description
          .replaceAll("v%HEXZONE_SPEC_VERSION%", SPEC_VERSION_TAG)
          .replaceAll("%HEXZONE_SPEC_VERSION%", SPEC_VERSION);
        const routeHtml = baseHtml
          .replace(
            /<title>[\s\S]*?<\/title>/,
            `<title>${escapeHtml(routeTitle)}</title>`,
          )
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
            `<meta name="description" content="${escapeHtml(routeDescription)}" />`,
          );
        fs.writeFileSync(path.join(targetDir, "index.html"), routeHtml, "utf-8");
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  define: {
    __HEXZONE_SPEC_VERSION__: JSON.stringify(SPEC_VERSION),
  },
  plugins: [react(), hexzoneSiteAssets()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    fs: {
      allow: [REPO_ROOT],
    },
  },
});
