import fs from "node:fs";
import { execFileSync } from "node:child_process";

const paths = [
    "app/business-ui.js",
    "index.html",
    "sw.js"
];

const original = Object.fromEntries(
    paths.map(p => [p, fs.readFileSync(p, "utf8")])
);

let ui = original["app/business-ui.js"];
let html = original["index.html"];
let sw = original["sw.js"];

if (!ui.includes('from "./business-charts.js"')) {
    ui =
        'import { renderAdvancedCharts } from "./business-charts.js";\n' +
        ui;

    const oldChart = '${chart(a.monthly)}';

    if (!ui.includes(oldChart)) {
        throw new Error("Previous analytics chart not found.");
    }

    ui = ui.replace(
        oldChart,
        '${renderAdvancedCharts(a)}'
    );
}

if (!html.includes("styles/business-charts.css")) {
    html = html.replace(
        "</head>",
        '<link rel="stylesheet" href="./styles/business-charts.css">\n</head>'
    );
}

const assets = [
    "./app/business-charts.js",
    "./styles/business-charts.css"
];

for (const asset of assets) {
    if (!fs.existsSync(asset)) {
        throw new Error("Missing: " + asset);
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
        missing.map(a => JSON.stringify(a) + ",").join("\n")
    );
}

sw = sw.replace(
    /const VERSION\s*=\s*["'][^"']+["']/,
    'const VERSION = "bol-khata-v2.0-dynamic-charts-01"'
);

const updated = {
    "app/business-ui.js": ui,
    "index.html": html,
    "sw.js": sw
};

execFileSync(
    process.execPath,
    ["--check", "app/business-charts.js"],
    { stdio: "inherit" }
);

for (const file of paths.filter(p => p.endsWith(".js"))) {
    const temp = file + ".validation.mjs";

    try {
        fs.writeFileSync(temp, updated[file]);

        execFileSync(
            process.execPath,
            ["--check", temp],
            { stdio: "inherit" }
        );
    } finally {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
}

for (const file of paths) {
    fs.writeFileSync(
        file + ".before-charts.bak",
        original[file]
    );

    fs.writeFileSync(file, updated[file]);

    console.log("UPDATED: " + file);
}

console.log("SUCCESS: Dynamic graphical analytics integrated.");
