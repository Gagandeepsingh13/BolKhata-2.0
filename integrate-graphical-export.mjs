import fs from "node:fs";
import { execFileSync } from "node:child_process";

const files = [
    "app/business-export.js",
    "index.html",
    "sw.js"
];

const original = Object.fromEntries(
    files.map(f => [f, fs.readFileSync(f, "utf8")])
);

let exporter = original["app/business-export.js"];
let html = original["index.html"];
let sw = original["sw.js"];

if (!exporter.includes('from "./graphical-export.js"')) {
    exporter =
        'import { runGraphicalExport } from "./graphical-export.js";\n' +
        exporter;

    if (
        !exporter.includes("await exportPowerPoint();") ||
        !exporter.includes("exportPDF();")
    ) {
        throw new Error(
            "Existing export buttons not found."
        );
    }

    exporter = exporter.replace(
        "await exportPowerPoint();",
        'await runGraphicalExport("pptx");'
    );

    exporter = exporter.replace(
        "exportPDF();",
        'await runGraphicalExport("pdf");'
    );
}

if (!html.includes("vendor/html2canvas.min.js")) {
    html = html.replace(
        "</head>",
        '<script src="./vendor/html2canvas.min.js"></script>\n</head>'
    );
}

const assets = [
    "./app/graphical-export.js",
    "./vendor/html2canvas.min.js"
];

for (const asset of assets) {
    if (!fs.existsSync(asset)) {
        throw new Error("Missing file: " + asset);
    }
}

const missing = assets.filter(a => !sw.includes(a));

if (missing.length) {
    if (!/const SHELL\s*=\s*\[/.test(sw)) {
        throw new Error("Offline cache list not found.");
    }

    sw = sw.replace(
        /const SHELL\s*=\s*\[/,
        "const SHELL = [\n" +
        missing.map(a =>
            JSON.stringify(a) + ","
        ).join("\n")
    );
}

sw = sw.replace(
    /const VERSION\s*=\s*["'][^"']+["']/,
    'const VERSION = "bol-khata-v2.0-graphical-export-01"'
);

const updated = {
    "app/business-export.js": exporter,
    "index.html": html,
    "sw.js": sw
};

execFileSync(
    process.execPath,
    ["--check", "app/graphical-export.js"],
    { stdio: "inherit" }
);

for (const file of files.filter(
    f => f.endsWith(".js")
)) {
    const temp = file + ".validation.mjs";

    try {
        fs.writeFileSync(temp, updated[file]);

        execFileSync(
            process.execPath,
            ["--check", temp],
            { stdio: "inherit" }
        );
    } finally {
        if (fs.existsSync(temp)) {
            fs.unlinkSync(temp);
        }
    }
}

for (const file of files) {
    fs.writeFileSync(
        file + ".before-graphical-export.bak",
        original[file]
    );

    fs.writeFileSync(file, updated[file]);

    console.log("UPDATED: " + file);
}

console.log("SUCCESS: Graphical PDF and PPT export integrated.");
