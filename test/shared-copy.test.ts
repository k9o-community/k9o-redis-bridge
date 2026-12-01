import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HEADER = "// Copy of @k9o-ext/bridge-shared 1.2.3 at b7f579e (one source). Do not edit here.";
const DIR = join(import.meta.dir, "..", "src", "shared");
const files = readdirSync(DIR).filter((f) => f.endsWith(".ts"));

describe("src/shared copies", () => {
  test("the directory holds the copied modules", () => {
    expect(files.length).toBeGreaterThan(1);
  });

  test("every copied file except index.ts starts with the header line", () => {
    for (const f of files.filter((n) => n !== "index.ts")) {
      const first = readFileSync(join(DIR, f), "utf8").split("\n")[0];
      expect({ file: f, first }).toEqual({ file: f, first: HEADER });
    }
  });

  test("no file in src/shared imports @k9o-ext/bridge-shared", () => {
    const importRe = /(?:from|import)\s*\(?\s*["']@k9o-ext\/bridge-shared["']/;
    for (const f of files) {
      expect({ file: f, imports: importRe.test(readFileSync(join(DIR, f), "utf8")) }).toEqual({ file: f, imports: false });
    }
  });
});
