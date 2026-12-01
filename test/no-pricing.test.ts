import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The manifest carries no `pricing` block. Read as text: manifest.ts is not type-checked against the installed SDK in every bridge repo.
describe("manifest has no pricing block", () => {
  test("manifest.ts declares no top-level pricing key", () => {
    const src = readFileSync(join(import.meta.dir, "..", "manifest.ts"), "utf8");
    expect(/^\s*pricing\s*:/m.test(src)).toBe(false);
  });
});
