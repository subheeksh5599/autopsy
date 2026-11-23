// Refuses to let a stale number, a dead path or a placeholder reach a reader.
//   npm run check            exit 1 on any finding
//
// - every test name the documents quote exists in test/
// - every repository path the documents mention exists
// - the test count the README states is the number of tests
// - the census, put-back and on-chain numbers the documents state are the ones the committed files hold
// - no TODO, FIXME, placeholder link or event name in the documents
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../src/env.js";

const DOCS = ["README.md", "QUICKSTART.md", "JUDGE.md", "ARCHITECTURE.md", "docs/SPEC.md", "docs/API-FEEDBACK.md", "docs/proof/README.md"].filter((f) => existsSync(path.join(ROOT, f)));
const findings: string[] = [];
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

// --- test names -----------------------------------------------------------------
const tests = readdirSync(path.join(ROOT, "test"))
  .filter((f) => f.endsWith(".test.ts"))
  .flatMap((f) => [...read(`test/${f}`).matchAll(/^\s+it\("((?:[^"\\]|\\.)+)"/gm)].map((m) => m[1]!.replace(/\\"/g, '"')));
const testSet = new Set(tests);

const isCommand = (s: string) => /^(npm|npx|node|git|claude|curl|\$|GET |POST |cd )/.test(s);
for (const doc of DOCS) {
  const text = read(doc);
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    const s = m[1]!;
    // A quoted test name: a sentence (5+ words), not a command, a path, a number or code.
    if (s.split(" ").length >= 5 && !isCommand(s) && !/[/{}=<>()]|^\d/.test(s) && /^[a-zA-Z]/.test(s) && !/\.(ts|json|md)$/.test(s)) {
      if (!testSet.has(s)) findings.push(`${doc}: quotes a test that does not exist: "${s}"`);
    }
    // A repository path.
    const p = s.replace(/[),.:]+$/, "");
    if (/^(src|test|scripts|docs|fixtures|data|landing|dashboard|\.github)\/[\w./*-]*$/.test(p) && !p.includes("*") && !p.includes("…")) {
      if (!existsSync(path.join(ROOT, p))) findings.push(`${doc}: mentions a path that does not exist: ${p}`);
    }
  }
  // Placeholders and leftovers.
  for (const [what, re] of [
    ["a TODO", /\bTODO\b|\bFIXME\b|\bTBD\b/],
    ["a placeholder link", /youtu\.be\/(xxx|VIDEO_ID)|example\.com\/your|\[link\]\(\)/],
    ["an event name", /hackathon|dorahacks|buidl/i],
  ] as const) {
    if (re.test(text)) findings.push(`${doc}: contains ${what}`);
  }
}

// --- the numbers ----------------------------------------------------------------
const readme = read("README.md");
const count = tests.length;
const badge = /tests-(\d+)%20passing/.exec(readme)?.[1];
if (Number(badge) !== count) findings.push(`README.md: the badge says ${badge} tests, the suite has ${count}`);
for (const m of readme.matchAll(/Tests\s+(\d+) passed \((\d+)\)/g)) if (Number(m[1]) !== count) findings.push(`README.md: the test output shows ${m[1]} tests, the suite has ${count}`);
for (const m of readme.matchAll(/^test\/\s+(\d+) tests/gm)) if (Number(m[1]) !== count) findings.push(`README.md: the layout says ${m[1]} tests, the suite has ${count}`);

const census = JSON.parse(read("docs/census/latest.json")) as { summary: { coinsCounted: number; poolPulledByInsiders: { coins: number; share: number; medianMinutesToPull: number; takenFromBuyersUsd: number; medianTakenUsd: number } } };
const p = census.summary.poolPulledByInsiders;
const must = (doc: string, text: string, needle: string, why: string) => {
  if (!text.includes(needle)) findings.push(`${doc}: should state "${needle}" (${why})`);
};
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
must("README.md", readme, `${p.coins} of ${census.summary.coinsCounted} (${Math.round(p.share * 100)}%)`, "census emptied share");
must("README.md", readme, usd(p.takenFromBuyersUsd), "census taken beyond put in");
must("README.md", readme, `${Math.round(p.medianMinutesToPull)} minutes`, "census median minutes to the pull");
must("README.md", readme, usd(p.medianTakenUsd), "census median taken");

const readd = (JSON.parse(read("docs/census/readd-check.json")) as { summary: { pulls: number; noReadd: number } }).summary;
must("README.md", readme, `${readd.noReadd} of ${readd.pulls}`, "pulling wallets that put nothing back");

const registry = JSON.parse(read("data/pullers.json")) as { wallets: number; walletsWithMoreThanOne: number };
must("README.md", readme, `${registry.walletsWithMoreThanOne} of ${registry.wallets}`, "creators that emptied more than one coin");

// The on-chain total the last full verify printed, if its output is committed.
if (existsSync(path.join(ROOT, "docs/proof/verify.txt"))) {
  const v = read("docs/proof/verify.txt");
  const all = /(\d+)\/(\d+) pulls confirmed on-chain overall/.exec(v);
  if (!all) findings.push("docs/proof/verify.txt: no overall on-chain total");
  else must("README.md", readme, `${all[1]} of ${all[2]}`, "pulls confirmed on-chain, from docs/proof/verify.txt");
}

if (findings.length) {
  for (const f of findings) console.error(`✗ ${f}`);
  console.error(`\n${findings.length} finding${findings.length === 1 ? "" : "s"}`);
  process.exit(1);
}
console.log(`✓ ${DOCS.length} documents: ${count} tests, every quoted test and path exists, every stated number matches`);
