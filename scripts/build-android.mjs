
import {
  mkdir,
  rm,
  cp,
  access
} from "node:fs/promises";

import path from "node:path";

import {
  fileURLToPath
} from "node:url";

const ROOT = fileURLToPath(
  new URL("../", import.meta.url)
);

const OUTPUT = path.join(ROOT, "www");

const ASSETS = [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  "app",
  "lib",
  "styles",
  "icons",
  "vendor"
];

console.log(
  "Preparing BolKhata Android assets..."
);

for (const asset of ASSETS) {
  await access(path.join(ROOT, asset));
}

await rm(OUTPUT, {
  recursive: true,
  force: true
});

await mkdir(OUTPUT, {
  recursive: true
});

for (const asset of ASSETS) {
  await cp(
    path.join(ROOT, asset),
    path.join(OUTPUT, asset),
    { recursive: true }
  );

  console.log(`Copied: ${asset}`);
}

console.log("");
console.log("Android web assets prepared.");
console.log(`Output: ${OUTPUT}`);
