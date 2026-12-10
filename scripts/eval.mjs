
/**
 * BolKhata 2.0
 * Local Intelligence Evaluation Engine
 *
 * Commands:
 * npm run eval
 * npm run eval -- rules
 * npm run eval -- app
 *
 * No API keys.
 * No external LLM.
 * No cloud dependencies.
 * No network calls.
 */

import { readFileSync } from "node:fs";
import { resolveTurn } from "../lib/intent/resolve.js";
import { understand } from "../lib/intent/understand.js";

const root = new URL("..", import.meta.url);

/* ---------------- Evaluation dataset ---------------- */

const set = process.env.EVAL_SET === "holdout"
  ? "holdout"
  : "cases";

const { roster, cases } = JSON.parse(
  readFileSync(
    new URL(`tests/eval/${set}.json`, root),
    "utf8"
  )
);

const MUTATING = new Set([
  "add_credit",
  "record_payment"
]);

/* ---------------- Result handling ---------------- */

function unknown() {
  return {
    intent: "unknown",
    customer: null,
    amount: null
  };
}

function outcome(result) {
  const {
    command,
    action,
    customerId,
    hint,
    candidates
  } = result;

  if (command.intent === "clarify") {
    return {
      intent: action,
      customer:
        hint === "new_customer"
          ? `new:${command.customer_name}`
          : `ambiguous:${candidates.length}`,
      amount: command.amount
    };
  }

  if (command.intent === "error") {
    return unknown();
  }

  return {
    intent: command.intent,
    customer: customerId,
    amount: command.amount
  };
}

/* ---------------- Evaluation grading ---------------- */

function grade(expected, got) {
  const sameCustomer =
    expected.customer == null ||
    got.customer === expected.customer ||
    (
      String(expected.customer).startsWith("new:") &&
      String(got.customer).startsWith("new:")
    );

  if (expected.intent === "unknown") {
    return got.intent === "unknown"
      ? "ok"
      : MUTATING.has(got.intent)
        ? "WRONG_SAVE"
        : "wrong";
  }

  const correct =
    got.intent === expected.intent &&
    sameCustomer &&
    (
      expected.amount == null ||
      got.amount === expected.amount
    );

  if (correct) {
    return "ok";
  }

  if (got.intent === "unknown") {
    return "asks";
  }

  return MUTATING.has(got.intent)
    ? "WRONG_SAVE"
    : "wrong";
}

/* ---------------- Evaluation runner ---------------- */

async function run(label, evaluate) {
  const tally = {
    ok: 0,
    confirm_ok: 0,
    confirm_wrong: 0,
    asks: 0,
    wrong: 0,
    WRONG_SAVE: 0,
    failed: 0
  };

  const problems = [];
  const times = [];

  for (const c of cases) {
    const started = performance.now();

    try {
      const got = await evaluate(c.text);

      times.push(
        performance.now() - started
      );

      let result = grade(c, got);

      if (got.proposal?.kind === "ask") {
        result = "asks";
      }

      if (got.proposal?.kind === "result") {
        result =
          grade(
            c,
            outcome(got.proposal.result)
          ) === "ok"
            ? "confirm_ok"
            : "confirm_wrong";
      }

      tally[result] += 1;

      if (result !== "ok") {
        problems.push(
          `${result.padEnd(15)} ${c.text}` +
          ` :: ${got.intent}/${got.customer}/${got.amount}`
        );
      }

    } catch (err) {
      tally.failed += 1;

      problems.push(
        `FAILED: ${c.text} :: ${err.message}`
      );
    }
  }

  /* ---------------- Performance ---------------- */

  times.sort((a, b) => a - b);

  const percentile = (p) =>
    (
      times[
        Math.min(
          times.length - 1,
          Math.floor(times.length * p)
        )
      ] ?? 0
    ).toFixed(2);

  const accuracy = cases.length
    ? (
        (tally.ok + tally.confirm_ok) /
        cases.length
      ) * 100
    : 0;

  /* ---------------- Evaluation report ---------------- */

  console.log("\n================================");
  console.log(label);
  console.log("================================");

  console.log(`Dataset: ${set}`);
  console.log(`Total cases: ${cases.length}`);
  console.log(`Correct: ${tally.ok}`);

  console.log(
    `Correct proposals: ${tally.confirm_ok}`
  );

  console.log(
    `Wrong proposals: ${tally.confirm_wrong}`
  );

  console.log(
    `Clarification/refused: ${tally.asks}`
  );

  console.log(
    `Wrong answers: ${tally.wrong}`
  );

  console.log(
    `WRONG SAVE: ${tally.WRONG_SAVE}`
  );

  console.log(
    `Failed: ${tally.failed}`
  );

  console.log(
    `Accuracy: ${accuracy.toFixed(2)}%`
  );

  console.log(
    `Median processing time: ${percentile(0.5)} ms`
  );

  console.log(
    `P90 processing time: ${percentile(0.9)} ms`
  );

  console.log("================================");

  if (process.env.EVAL_QUIET !== "1") {
    if (problems.length) {
      console.log("\nCases requiring improvement:");
      console.log(problems.join("\n"));
    } else {
      console.log("\nAll cases passed.");
    }
  }

  if (tally.WRONG_SAVE || tally.failed) {
    process.exitCode = 1;
  }
}

/* ---------------- Evaluation targets ---------------- */

const targets = process.argv.slice(2);

if (!targets.length) {
  targets.push("rules", "app");
}

console.log("\nBolKhata 2.0");
console.log("Local Intelligence Evaluation");
console.log("External AI: Disabled");
console.log("API keys: Not required");
console.log("Processing: Local");

/* ---------------- Execute evaluation ---------------- */

for (const target of targets) {

  if (target === "rules") {

    await run(
      "Local Rules Engine",
      async (text) =>
        outcome(
          resolveTurn(text, roster)
        )
    );

  } else if (target === "app") {

    await run(
      "BolKhata Local Smart Engine",
      async (text) => {

        const decision = understand({
          transcript: text,
          roster,
          rules: resolveTurn(text, roster),
          ai: null
        });

        if (
          decision.kind === "ask" ||
          decision.confirm
        ) {
          return {
            ...unknown(),
            proposal: decision
          };
        }

        return outcome(decision.result);
      }
    );

  } else {

    console.error(
      `Unsupported evaluation target: ${target}`
    );

    process.exitCode = 1;
  }
}

console.log("\nLocal evaluation completed.");
