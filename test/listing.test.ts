import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";

// The listing states only what the surface-only bridge declares: Redis as an install-bound source and sink.
const REMOVED_CLAIMS = ["reads from", "writes", "write out", "written out", "XADD", "XREAD", "keyspace", "RESP", "ACL", "CDC", "write-back", "Maker-Checker", "conflict", "audit-ledger", "identity-aware", "bidirectional", "Pattern I", "Anchor", "Keystone", "RLS", "WASM", "schema", "sync"];

function listingText(): string {
  const m = manifest as unknown as { description: string; listing: Record<string, unknown> };
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")) as { description: string };
  return [m.description, pkg.description, ...Object.values(m.listing).flatMap((v) => (Array.isArray(v) ? v : [v])).map(String)].join("\n");
}

describe("listing text", () => {
  test("tagline is at most 64 characters", () => {
    expect((manifest.listing as unknown as { tagline: string }).tagline.length).toBeLessThanOrEqual(64);
  });
  for (const claim of REMOVED_CLAIMS) {
    test(`does not claim: ${claim}`, () => {
      expect(listingText().toLowerCase()).not.toContain(claim.toLowerCase());
    });
  }
});

describe("listing documentation_url", () => {
  test("is the community docs path built from the manifest slug", () => {
    expect((manifest.listing as unknown as { documentation_url?: string }).documentation_url).toBe(`https://github.com/k9o-community/k9o-${manifest.slug}/docs/`);
  });
});
