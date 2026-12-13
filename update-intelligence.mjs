import fs from "node:fs";
import { execFileSync } from "node:child_process";

const file = "app/main.js";
const original = fs.readFileSync(file, "utf8");
let source = original;

function replaceOnce(pattern, replacement, label) {
    const matches = source.match(pattern);

    if (!matches || matches.length !== 1) {
        throw new Error("Cannot safely update: " + label);
    }

    source = source.replace(pattern, replacement);
    console.log("UPDATED: " + label);
}

replaceOnce(
    /async function requestCommit\(\{ command, customerId, heard = "", turnId = uuid\(\) \}\) \{[\s\S]*?\n\}/g,
    `async function requestCommit({
        command,
        customerId,
        heard = "",
        turnId = uuid()
    }) {
        const customer = targetCustomer(command, customerId);

        hold({
            command,
            customerId: customer?.id ?? customerId,
            reason: "answer",
            heard,
            turnId
        });
    }`,
    "Mandatory transaction confirmation"
);

replaceOnce(
    /function proposeDraft\(draft\) \{[\s\S]*?\n\}/g,
    `function proposeDraft(draft) {
        state.draft = null;

        const entry = {
            command: commandFromDraft(draft),
            customerId: draft.customerId,
            heard: draft.transcript
        };

        hold({
            ...entry,
            reason: "answer"
        });
    }`,
    "Completed conversation requires confirmation"
);

replaceOnce(
    /if \(view\.type === "held"\) \{\s*if \(answer === "yes"\) await confirmHeld\(\);\s*else if \(answer === "no"\) ACTIONS\["cancel-held"\]\(\);\s*return Boolean\(answer\);\s*\}/g,
    `if (view.type === "held") {
        if (answer === "yes") {
            await confirmHeld();
            return true;
        }

        if (answer === "no") {
            ACTIONS["cancel-held"]();
            return true;
        }

        const correction = String(text || "").trim().match(
            /^(?:change amount to|make it|amount|change|correct|nahi|nahin|नहीं|रकम|राशि)\\s+(\\d+)\\s*(?:rupees|rupaye|रुपये|kar do|कर दो)?$/i
        );

        if (correction && state.held) {
            const amount = Number(correction[1]);

            if (
                Number.isSafeInteger(amount) &&
                amount > 0 &&
                amount <= 1000000 &&
                !state.held.command.items?.length
            ) {
                const previous = state.held;
                state.held = null;

                hold({
                    command: {
                        ...previous.command,
                        amount
                    },
                    customerId: previous.customerId,
                    turnId: previous.turnId,
                    forceNew: previous.forceNew,
                    reason: "answer",
                    heard: text
                });

                return true;
            }

            speakText("Please enter a valid amount or cancel this transaction.");
            return true;
        }

        return false;
    }`,
    "Conversational amount correction"
);

const temp = "app/main.validation.mjs";

try {
    fs.writeFileSync(temp, source, "utf8");

    execFileSync(
        process.execPath,
        ["--check", temp],
        { stdio: "inherit" }
    );

    fs.writeFileSync(
        "app/main-before-intelligence.bak",
        original,
        "utf8"
    );

    fs.writeFileSync(file, source, "utf8");

    console.log("");
    console.log("SUCCESS: Intelligent confirmation updated.");
    console.log("Backup created successfully.");
} finally {
    if (fs.existsSync(temp)) {
        fs.unlinkSync(temp);
    }
}
