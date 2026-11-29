#!/usr/bin/env node
/**
 * Zero-dependency static server for development and tests.
 *   node scripts/serve.mjs            -> http://localhost:3000
 *   PORT=8080 node scripts/serve.mjs
 *   HOST=0.0.0.0 node scripts/serve.mjs   (LAN; note: voice needs HTTPS off-localhost)
 *
 * Production uses nginx in Docker; this mirrors its headers closely enough
 * for local work.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

// Only the app is served: no tests, scripts or dependencies.
const BLOCKED = /^\/(node_modules|tests|scripts|screenshots)(\/|$)/;

const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (BLOCKED.test(path) || path.split("/").some((part) => part.startsWith(".") && part.length > 1)) {
      res.writeHead(404).end("Not found");
      return;
    }
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT + sep)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) {
      res.writeHead(404).end("Not found");
      return;
    }
    const type = TYPES[extname(file)] || "application/octet-stream";
    const noCache = /(index\.html|sw\.js|manifest\.webmanifest)$/.test(file);
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": noCache ? "no-cache" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "microphone=(self)",
    });
    res.end(await readFile(file));
  } catch (err) {
    res.writeHead(500).end("Server error");
    console.error(err);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Bol Khata dev server: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
});

export default server;
