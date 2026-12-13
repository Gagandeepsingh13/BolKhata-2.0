import fs from "node:fs";

const libraries = [
    "vendor/jspdf.umd.min.js",
    "vendor/pptxgen.bundle.js",
    "vendor/html2canvas.min.js"
];

for (const file of libraries) {
    if (!fs.existsSync(file)) {
        throw new Error("Missing library: " + file);
    }

    if (fs.statSync(file).size === 0) {
        throw new Error("Empty library: " + file);
    }

    console.log("FOUND: " + file);
}

let html = fs.readFileSync("index.html", "utf8");
let sw = fs.readFileSync("sw.js", "utf8");

fs.writeFileSync("index.html.before-library-fix.bak", html);
fs.writeFileSync("sw.js.before-library-fix.bak", sw);

for (const file of libraries) {
    const escaped = file.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    const pattern = new RegExp(
        '<script\\b[^>]*src=["\'][^"\']*' +
        escaped +
        '(?:\\?[^"\']*)?["\'][^>]*>\\s*</script>',
        "gi"
    );

    html = html.replace(pattern, "");
}

if (!html.includes("</head>")) {
    throw new Error("HTML head not found.");
}

const scripts = libraries.map(file =>
    `<script src="./${file}"></script>`
).join("\n");

html = html.replace(
    "</head>",
    scripts + "\n</head>"
);

const missing = libraries
    .map(file => "./" + file)
    .filter(file => !sw.includes(file));

if (missing.length) {
    if (!/const SHELL\s*=\s*\[/.test(sw)) {
        throw new Error("Offline cache list not found.");
    }

    sw = sw.replace(
        /const SHELL\s*=\s*\[/,
        "const SHELL = [\n" +
        missing.map(file =>
            JSON.stringify(file) + ","
        ).join("\n")
    );
}

sw = sw.replace(
    /const VERSION\s*=\s*["'][^"']+["']/,
    'const VERSION = "bol-khata-v2.0-library-fix-02"'
);

fs.writeFileSync("index.html", html, "utf8");
fs.writeFileSync("sw.js", sw, "utf8");

console.log("SUCCESS: All report libraries configured.");
