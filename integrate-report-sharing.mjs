import fs from "node:fs";
import { execFileSync } from "node:child_process";

const files = [
    "app/main.js",
    "app/graphical-export.js",
    "index.html",
    "sw.js"
];

const original = Object.fromEntries(
    files.map(f => [f, fs.readFileSync(f, "utf8")])
);

let main = original["app/main.js"];
let exporter = original["app/graphical-export.js"];
let html = original["index.html"];
let sw = original["sw.js"];

if (!main.includes('from "./report-sharing.js"')) {
    main =
        'import { openReportSharing } from "./report-sharing.js";\n' +
        main;

    const anchor = "function shareReport(kind) {";

    if (main.split(anchor).length !== 2) {
        throw new Error("Old sharing function not found.");
    }

    main = main.replace(
        anchor,
        `function shareReport(kind) {
            if (kind !== "dues") {
                if (route.screen !== "reports") {
                    navigate("#reports");
                }

                setTimeout(() => {
                    try {
                        openReportSharing();
                    } catch (error) {
                        window.alert(error.message);
                    }
                }, 250);

                return;
            }
        `
    );
}

if (!exporter.includes("returnFile = false")) {
    const oldFunction =
        "export async function exportGraphicalPDF() {";

    const oldSave =
        'doc.save(filename(ctx.report, "pdf"));';

    if (
        !exporter.includes(oldFunction) ||
        !exporter.includes(oldSave)
    ) {
        throw new Error(
            "Graphical PDF function not found."
        );
    }

    exporter = exporter.replace(
        oldFunction,
        `export async function exportGraphicalPDF(
            { returnFile = false } = {}
        ) {`
    );

    exporter = exporter.replace(
        oldSave,
        `if (returnFile) {
            return new File(
                [doc.output("blob")],
                filename(ctx.report, "pdf"),
                { type: "application/pdf" }
            );
        }

        doc.save(filename(ctx.report, "pdf"));`
    );
}

if (!html.includes("styles/report-sharing.css")) {
    html = html.replace(
        "</head>",
        '<link rel="stylesheet" href="./styles/report-sharing.css">\n</head>'
    );
}

const assets = [
    "./app/report-sharing.js",
    "./styles/report-sharing.css"
];

for (const asset of assets) {
    if (!fs.existsSync(asset)) {
        throw new Error("Missing: " + asset);
    }
}

const missing = assets.filter(
    asset => !sw.includes(asset)
);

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
    'const VERSION = "bol-khata-v2.0-file-sharing-01"'
);

const updated = {
    "app/main.js": main,
    "app/graphical-export.js": exporter,
    "index.html": html,
    "sw.js": sw
};

execFileSync(
    process.execPath,
    ["--check", "app/report-sharing.js"],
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
        file + ".before-sharing.bak",
        original[file]
    );

    fs.writeFileSync(file, updated[file]);

    console.log("UPDATED: " + file);
}

console.log("SUCCESS: Graphical report sharing integrated.");
