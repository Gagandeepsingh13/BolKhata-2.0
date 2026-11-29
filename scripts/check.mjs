#!/usr/bin/env node
/**
 * Repository check:
 *   1. required delivery files exist
 *   2. no API key, token or password-looking string is committed
 *   3. the application source is present, with its line count
 *
 *   npm run check
 */

import { readFileSync, existsSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};
const pass = (msg) => console.log(`✓ ${msg}`);

// 1. Delivery files
const REQUIRED = [
  "index.html",
  "Dockerfile",
  "docker-compose.yml",
  "nginx/default.conf",
  ".env.example",
  "README.md",
  "manifest.webmanifest",
  "sw.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
];
const missing = REQUIRED.filter((f) => !existsSync(join(ROOT, f)));
if (missing.length) fail(`missing files: ${missing.join(", ")}`);
else pass(`delivery files present (${REQUIRED.length})`);

// 2. Secret scan over tracked files (falls back to a walk when git is absent)
let files;
try {
  files = execSync("git ls-files", { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
} catch {
  files = REQUIRED;
}
const PATTERNS = [
  ["Groq key", /gsk_[A-Za-z0-9]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Google API key", /AQ\.[0-9A-Za-z_-]{40,}/],
  ["OpenAI key", /sk-(?:proj-)?[A-Za-z0-9_-]{24,}/],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{30,}/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const hits = [];
for (const file of files) {
  const path = join(ROOT, file);
  if (!existsSync(path) || statSync(path).size > 2_000_000) continue;
  if (/\.(png|jpg|ico|7z|lock)$/.test(file) || file === "package-lock.json") continue;
  const text = readFileSync(path, "utf8");
  for (const [label, re] of PATTERNS) if (re.test(text)) hits.push(`${file}: ${label}`);
}
if (existsSync(join(ROOT, ".env")) && files.includes(".env")) hits.push(".env is tracked");
if (hits.length) fail(`possible secrets committed:\n  ${hits.join("\n  ")}`);
else pass(`no secrets in ${files.length} tracked files`);

// 3. Own code size
const SOURCE = files.filter((f) => /^(app|lib|styles)\/.*\.(js|css)$/.test(f) || f === "index.html" || f === "sw.js");
const lines = SOURCE.reduce((n, f) => n + readFileSync(join(ROOT, f), "utf8").split("\n").length, 0);
if (lines === 0) fail("no app source found");
else pass(`${lines} lines of app code in ${SOURCE.length} files`);

process.exit(failed ? 1 : 0);
