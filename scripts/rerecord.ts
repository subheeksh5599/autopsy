// Re-records every autopsy case under fixtures/ (folders holding a case.json) against the live API.
// Run after a change to what the autopsy asks for.   npx tsx scripts/rerecord.ts [case ...]
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { autopsy } from "../src/autopsy.js";
import { ROOT, loadEnv } from "../src/env.js";

loadEnv();
const root = path.join(ROOT, "fixtures");
const only = process.argv.slice(2);
for (const name of readdirSync(root)) {
  const file = path.join(root, name, "case.json");
  if (!existsSync(file) || (only.length && !only.includes(name))) continue;
  const c = JSON.parse(readFileSync(file, "utf8")) as { platform: string; token: string; wallet: string; note?: string };
  for (const f of readdirSync(path.join(root, name))) if (f.endsWith(".json.gz")) rmSync(path.join(root, name, f));
  const now = Date.now();
  const cmc = new Cmc({ key: process.env.CMC_API_KEY, mode: { kind: "record", dir: path.join(root, name) } });
  const r = await autopsy(cmc, { ...c, now });
  writeFileSync(file, JSON.stringify({ ...c, now }, null, 2) + "\n");
  console.log(`${name}: ${r.verdict} · ${r.calls.length} calls · ${r.credits} credits\n  ${r.headline}`);
}
