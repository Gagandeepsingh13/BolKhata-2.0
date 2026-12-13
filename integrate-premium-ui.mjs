import fs from "node:fs";
import { execFileSync } from "node:child_process";

const paths = [
    "app/main.js",
    "index.html",
    "sw.js"
];

const original = Object.fromEntries(
    paths.map(p => [p, fs.readFileSync(p, "utf8")])
);

let main = original["app/main.js"];
let html = original["index.html"];
let sw = original["sw.js"];

if (!main.includes('from "./premium-ui.js"')) {
    main =
        'import { renderPremiumHome } from "./premium-ui.js";\n' +
        main;

    const anchor = /function render\(\)\s*\{/;

    if (!anchor.test(main)) {
        throw new Error("Render function not found.");
    }

    main = main.replace(
        anchor,
        `function render() {
            queueMicrotask(() => {
                if (
                    route.screen === "home" &&
                    getSession()
                ) {
                    renderPremiumHome();
                }
            });
        `
    );
}

if (!html.includes("styles/premium-ui.css")) {
    if (!html.includes("</head>")) {
        throw new Error("HTML head not found.");
    }

    html = html.replace(
        "</head>",
        '<link rel="stylesheet" href="./styles/premium-ui.css">\n</head>'
    );
}

const assets = [
    "./app/premium-ui.js",
    "./styles/premium-ui.css"
];

for (const asset of assets) {
    if (!fs.existsSync(asset)) {
        throw new Error("Missing file: " + asset);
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

if (!/const VERSION\s*=\s*["'][^"']+["']/.test(sw)) {
    throw new Error("Service worker version not found.");
}

sw = sw.replace(
    /const VERSION\s*=\s*["'][^"']+["']/,
    'const VERSION = "bol-khata-v2.0-premium-workspace-01"'
);

const updated = {
    "app/main.js": main,
    "index.html": html,
    "sw.js": sw
};

execFileSync(
    process.execPath,
    ["--check", "app/premium-ui.js"],
    { stdio: "inherit" }
);

for (const file of paths.filter(
    p => p.endsWith(".js")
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

for (const file of paths) {
    fs.writeFileSync(
        file + ".before-premium.bak",
        original[file]
    );

    fs.writeFileSync(
        file,
        updated[file]
    );

    console.log("UPDATED: " + file);
}

console.log("");
console.log("SUCCESS: Premium UI integrated.");
console.log("SUCCESS: Home analytics integrated.");
console.log("SUCCESS: Offline cache updated.");
