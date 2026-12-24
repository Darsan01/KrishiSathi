#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const locales = ["en", "ne", "hi"];
const dicts = Object.fromEntries(
  locales.map((l) => [l, JSON.parse(readFileSync(join(root, `${l}.json`), "utf8"))]),
);
const reference = Object.keys(dicts.en).sort();
let failed = false;
for (const locale of locales) {
  const keys = Object.keys(dicts[locale]).sort();
  const missing = reference.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !reference.includes(k));
  const empty = keys.filter((k) => !String(dicts[locale][k]).trim());
  if (missing.length || extra.length || empty.length) {
    failed = true;
    console.error(`${locale}: missing=[${missing}] extra=[${extra}] empty=[${empty}]`);
  } else {
    console.log(`${locale}: ${keys.length} keys OK`);
  }
}
if (failed) process.exit(1);
console.log(`i18n check passed: ${reference.length} identical keys across ${locales.join("/")}`);
