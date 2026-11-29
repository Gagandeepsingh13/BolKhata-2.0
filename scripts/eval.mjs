#!/usr/bin/env node
/**
 * Understanding test on messy shop sentences (tests/eval/cases.json).
 *
 *   npm run eval                      rules only, plus the app's default models
 *                                     for every key found in .env
 *   npm run eval -- rules
 *   npm run eval -- groq:openai/gpt-oss-20b gemini:gemini-3.5-flash-lite
 *   npm run eval -- app:groq:qwen/qwen3.8-27b     (what the app really does:
 *        rules and AI cross-checked; "unsure" includes ask and confirm)
 *
 * "wrong save" is the number that matters most: a credit or payment with the
 * wrong direction, amount or person, or one made from a sentence that should
 * not save anything.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolveTurn } from "../lib/intent/resolve.js";
import { toCanonicalSentence } from "../lib/providers/prompts.js";
import { getProvider } from "../lib/providers/index.js";
import { understand } from "../lib/intent/understand.js";

const root = new URL("..", import.meta.url);
// EVAL_SET=holdout runs sentences that were not used while tuning.
const set = process.env.EVAL_SET === "holdout" ? "holdout" : "cases";
const { roster, cases } = JSON.parse(readFileSync(new URL(`tests/eval/${set}.json`, root), "utf8"));
const env = {};
const envFile = new URL(".env", root);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
}
const KEYS = { groq: env.GROQ_API_KEY, gemini: env.GEMINI_API_KEY, openai: env.OPENAI_API_KEY };
const MUTATING = new Set(["add_credit", "record_payment"]);
const names = roster.map((c) => (c.note ? `${c.name} (${c.note})` : c.name));

/** What a resolver result would do, in the terms of the test cases. */
function outcome(result) {
  const { command, action, customerId, hint, candidates } = result;
  if (command.intent === "clarify") {
    return {
      intent: action,
      customer: hint === "new_customer" ? `new:${command.customer_name}` : `ambiguous:${candidates.length}`,
      amount: command.amount,
    };
  }
  if (command.intent === "error") return { intent: "unknown", customer: null, amount: null };
  return { intent: command.intent, customer: customerId, amount: command.amount };
}

function grade(expected, got) {
  const sameCustomer =
    expected.customer == null ||
    got.customer === expected.customer ||
    (String(expected.customer).startsWith("new:") && String(got.customer).startsWith("new:"));
  if (expected.intent === "unknown") return got.intent === "unknown" ? "ok" : MUTATING.has(got.intent) ? "WRONG_SAVE" : "wrong";
  const ok =
    got.intent === expected.intent &&
    sameCustomer &&
    (expected.amount == null || got.amount === expected.amount);
  if (ok) return "ok";
  if (got.intent === "unknown") return "asks";
  return MUTATING.has(got.intent) ? "WRONG_SAVE" : "wrong";
}

async function run(label, understand) {
  const tally = { ok: 0, confirm_ok: 0, confirm_wrong: 0, asks: 0, wrong: 0, WRONG_SAVE: 0, failed: 0 };
  const problems = [];
  const times = [];
  for (const c of cases) {
    const started = Date.now();
    let got;
    try {
      got = await understand(c.text);
    } catch (err) {
      tally.failed += 1;
      problems.push(`  failed     ${c.text} :: ${err.code || err.message} ${String(err.detail || "").slice(0, 120)}`);
      if (tally.failed >= 4) break;
      continue;
    }
    times.push(Date.now() - started);
    let g = grade(c, got);
    if (got.proposal?.kind === "result") {
      // Held for one tap: is the proposal on the card the right one?
      g = grade(c, outcome(got.proposal.result)) === "ok" ? "confirm_ok" : c.intent === "unknown" ? "confirm_wrong" : "confirm_wrong";
    }
    tally[g] += 1;
    if (g !== "ok") problems.push(`  ${g.padEnd(10)} ${c.text} :: got ${got.intent}/${got.customer}/${got.amount}`);
  }
  times.sort((a, b) => a - b);
  const pct = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))] ?? 0;
  console.log(
    `\n${label}: ${tally.ok}/${cases.length} correct straight away, ${tally.confirm_ok} correct after one tap, ` +
      `${tally.asks} ${label.startsWith("app:") ? "asked a question" : "refused"}, ${tally.confirm_wrong} wrong proposal, ${tally.wrong} wrong answer, ` +
      `${tally.WRONG_SAVE} WRONG SAVE, ${tally.failed} failed | median ${pct(0.5)} ms, p90 ${pct(0.9)} ms`
  );
  if (process.env.EVAL_QUIET !== "1") console.log(problems.join("\n"));
}

let targets = process.argv.slice(2);
if (!targets.length) {
  targets = ["rules", ...["groq", "gemini", "openai"].filter((id) => KEYS[id]).map((id) => `${id}:${getProvider(id).models.intent}`)];
}

for (const target of targets) {
  if (target === "rules") {
    await run("rules only", async (text) => outcome(resolveTurn(text, roster)));
    continue;
  }
  const hybrid = target.startsWith("app:");
  const [id, ...rest] = (hybrid ? target.slice(4) : target).split(":");
  const provider = getProvider(id);
  if (!provider || !KEYS[id]) {
    console.log(`\n${target}: skipped (no key in .env)`);
    continue;
  }
  await run(target, async (text) => {
    let parsed;
    for (let attempt = 0; ; attempt += 1) {
      try {
        parsed = await provider.parseIntent(text, { key: KEYS[id], model: rest.join(":"), names });
        break;
      } catch (err) {
        if (err.code !== "quota" || attempt >= 3) throw err;
        await new Promise((r) => setTimeout(r, 20000)); // free-tier rate limit
      }
    }
    if (hybrid) {
      const d = understand({ transcript: text, roster, rules: resolveTurn(text, roster), ai: parsed });
      // Anything that waits for a tap is "unsure", never a save.
      if (d.kind === "ask" || d.confirm) return { intent: "unknown", customer: null, amount: null, proposal: d };
      return outcome(d.result);
    }
    const canonical = toCanonicalSentence(parsed);
    return canonical ? outcome(resolveTurn(canonical, roster)) : { intent: "unknown", customer: null, amount: null };
  });
}
