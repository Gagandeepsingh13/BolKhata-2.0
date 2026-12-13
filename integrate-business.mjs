import fs from "node:fs";
import { execFileSync } from "node:child_process";

const main = fs.readFileSync("app/main.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");

let nextMain = main;
let nextHtml = html;
let nextSw = sw;

if (!nextMain.includes('from "./business-ui.js"')) {
    nextMain =
        'import { renderBusinessAnalytics } from "./business-ui.js";\n' +
        nextMain;

    if (!/function render\(\)\s*\{/.test(nextMain)) {
        throw new Error("Render function not found.");
    }

    nextMain = nextMain.replace(
        /function render\(\)\s*\{/,
        `function render() {
            queueMicrotask(() => {
                if (
                    route.screen === "reports" &&
                    getSession()
                ) {
                    renderBusinessAnalytics();
                }
            });
        `
    );
}

if (!nextHtml.includes("styles/business.css")) {
    if (!nextHtml.includes("</head>")) {
        throw new Error("HTML head not found.");
    }

    nextHtml = nextHtml.replace(
        "</head>",
        '<link rel="stylesheet" href="./styles/business.css">\n</head>'
    );
}

const assets = [
    "./app/business-analytics.js",
    "./app/business-ui.js",
    "./styles/business.css"
];

const missing = assets.filter(
    asset => !nextSw.includes(asset)
);

if (missing.length) {
    if (!/const SHELL\s*=\s*\[/.test(nextSw)) {
        throw new Error("Service worker asset list not found.");
    }

    nextSw = nextSw.replace(
        /const SHELL\s*=\s*\[/,
        "const SHELL = [\n" +
        missing.map(a => JSON.stringify(a) + ",").join("\n")
    );
}

if (!/const VERSION\s*=\s*["'][^"']+["']/.test(nextSw)) {
    throw new Error("Service worker version not found.");
}

nextSw = nextSw.replace(
    /const VERSION\s*=\s*["'][^"']+["']/,
    'const VERSION = "bol-khata-v2.0-business-intelligence-01"'
);

const changes = [
    ["app/main.js", main, nextMain],
    ["index.html", html, nextHtml],
    ["sw.js", sw, nextSw]
];

for (const [file, original, updated] of changes) {
    if (file.endsWith(".js")) {
        const temp = file + ".validation.mjs";

        try {
            fs.writeFileSync(temp, updated, "utf8");
            execFileSync(
                process.execPath,
                ["--check", temp],
                { stdio: "inherit" }
            );
        } finally {
            if (fs.existsSync(temp)) fs.unlinkSync(temp);
        }
    }
}

for (const [file, original, updated] of changes) {
    fs.writeFileSync(
        file + ".before-business.bak",
        original,
        "utf8"
    );

    fs.writeFileSync(file, updated, "utf8");

    console.log("UPDATED: " + file);
}

console.log("SUCCESS: Business intelligence integrated.");
