import { describe, expect, test } from "bun:test";
import { manifest } from "../manifest.ts";
import { declaration } from "../docs/snippets/illustrative/the-declaration.ts";

describe("declaration snippet", () => {
  test("matches the surfaces and permissions in the manifest", () => {
    expect(declaration.surfaces).toEqual(manifest.surfaces as unknown as typeof declaration.surfaces);
    expect(declaration.permissions).toEqual(manifest.permissions as unknown as typeof declaration.permissions);
  });
});
