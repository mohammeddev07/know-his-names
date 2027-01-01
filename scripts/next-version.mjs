/*
 * Prints the tag for the next release, given the existing tags on stdin: one
 * patch after the latest, or the version in package.json once that is raised
 * past it. Used by .github/workflows/release.yml.
 */
import { readFileSync } from "node:fs";

const parse = (text) =>
  /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim())?.slice(1).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const wanted = parse(version);
if (!wanted)
  throw new Error(`package.json has an unusable version: ${version}`);

const latest = readFileSync(0, "utf8")
  .split("\n")
  .map(parse)
  .filter(Boolean)
  .sort(compare)
  .at(-1);

const next =
  latest && compare(wanted, latest) <= 0
    ? [latest[0], latest[1], latest[2] + 1]
    : wanted;
console.log(`v${next.join(".")}`);
