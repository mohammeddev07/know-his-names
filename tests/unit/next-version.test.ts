// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const [major, minor, patch] = version.split(".").map(Number);
const next = (...tags: string[]) =>
  execFileSync("node", ["scripts/next-version.mjs"], {
    input: tags.join("\n"),
    encoding: "utf8",
  }).trim();

it("starts from, or moves up to, the version in package.json", () => {
  expect(next()).toBe(`v${version}`);
  expect(next("v0.0.9", "not-a-version", "v9.9.9-beta")).toBe(`v${version}`);
});

it("otherwise adds one patch to the latest tag, compared as numbers", () => {
  expect(next(`v${version}`)).toBe(`v${major}.${minor}.${patch + 1}`);
  expect(next(`v${major + 1}.0.10`, `v${major + 1}.0.9`)).toBe(
    `v${major + 1}.0.11`,
  );
});
