import { describe, expect, test } from "bun:test";
import {
  canonicaliseTypeName,
  validateColumnMappingShape,
  validateTableMappingShape,
  coerceRawValueToStack,
  coerceStackValueToRaw,
  mapRowToDocument,
  mapDocumentToRow,
  type ColumnMapping,
  type TableMapping,
  type StackType,
} from "../../src/shared/schema-mapper-helpers.ts";

const PG_ALIASES: Record<string, string> = {
  int4: "integer",
  int8: "bigint",
  "character varying": "varchar",
  bool: "boolean",
  "timestamp with time zone": "timestamptz",
};
const PG_KNOWN = new Set<string>(["integer", "bigint", "varchar", "boolean", "timestamptz", "text", "jsonb"]);

const pgResolveStackType = (t: string): StackType => {
  switch (t) {
    case "integer":
    case "bigint":
      return "number";
    case "varchar":
    case "text":
    case "timestamptz":
      return "string";
    case "boolean":
      return "boolean";
    case "jsonb":
      return "object";
    default:
      return "unknown";
  }
};

describe("canonicaliseTypeName", () => {
  test("applies alias table", () => {
    expect(canonicaliseTypeName("int4", PG_ALIASES, PG_KNOWN)).toBe("integer");
    expect(canonicaliseTypeName("character varying", PG_ALIASES, PG_KNOWN)).toBe("varchar");
  });

  test("strips parameter suffix", () => {
    expect(canonicaliseTypeName("varchar(255)", PG_ALIASES, PG_KNOWN)).toBe("varchar");
    expect(canonicaliseTypeName("text", PG_ALIASES, PG_KNOWN)).toBe("text");
  });

  test("unknown types return unknown", () => {
    expect(canonicaliseTypeName("xml", PG_ALIASES, PG_KNOWN)).toBe("unknown");
  });

  test("case + whitespace insensitive", () => {
    expect(canonicaliseTypeName("  INTEGER  ", PG_ALIASES, PG_KNOWN)).toBe("integer");
  });
});

describe("validateColumnMappingShape", () => {
  test("accepts a valid mapping", () => {
    const c: ColumnMapping = { vendorColumn: "user_id", vendorType: "integer", k9oField: "userId", nullable: false };
    expect(() => validateColumnMappingShape(c, PG_KNOWN)).not.toThrow();
  });

  test("rejects invalid identifier shapes", () => {
    expect(() => validateColumnMappingShape(
      { vendorColumn: "User-Id", vendorType: "integer", k9oField: "userId", nullable: false },
      PG_KNOWN,
    )).toThrow(/lowercase/);
    expect(() => validateColumnMappingShape(
      { vendorColumn: "id", vendorType: "integer", k9oField: "1bad", nullable: false },
      PG_KNOWN,
    )).toThrow(/identifier/);
  });

  test("rejects unknown vendorType", () => {
    expect(() => validateColumnMappingShape(
      { vendorColumn: "x", vendorType: "xml", k9oField: "x", nullable: false },
      PG_KNOWN,
    )).toThrow(/unknown type/);
  });

  test("rejects vendorColumn/k9oField over 63 chars (identifier profile length bound)", () => {
    const long64 = "a".repeat(64);
    expect(() => validateColumnMappingShape(
      { vendorColumn: long64, vendorType: "integer", k9oField: "userId", nullable: false },
      PG_KNOWN,
    )).toThrow(/exceeds 63/);
    expect(() => validateColumnMappingShape(
      { vendorColumn: "user_id", vendorType: "integer", k9oField: long64, nullable: false },
      PG_KNOWN,
    )).toThrow(/exceeds 63/);
  });

  test("accepts exactly 63 chars", () => {
    const exactly63 = "a".repeat(63);
    expect(() => validateColumnMappingShape(
      { vendorColumn: exactly63, vendorType: "integer", k9oField: exactly63, nullable: false },
      PG_KNOWN,
    )).not.toThrow();
  });

  // Mandatory negative-control set: NUL, bidi override, ZWSP,
  // homoglyph pair, LF, invalid UTF-8 (as \u escapes, never raw bytes) must
  // all reject. The existing ASCII-only regexes reject every one of these
  // by construction (not one non-ASCII codepoint is in [a-z0-9_] or
  // [A-Za-z0-9_]) -- this test makes that structural guarantee explicit
  // rather than incidental, per the negative-control requirement.
  // Escapes only: raw bidi/zero-width bytes must never
  // appear literally in source.
  test("negative controls: non-ASCII/control codepoints all reject", () => {
    const malicious = [
      "user\u0000id",   // NUL
      "user\u202Eid",   // RIGHT-TO-LEFT OVERRIDE (bidi) -- Trojan-Source class
      "user\u200Bid",   // ZERO WIDTH SPACE
      "\u0430dmin",     // Cyrillic U+0430 homoglyph for Latin 'a'
      "user\nid",       // LF
      "user\u2028id",   // LINE SEPARATOR (Zl)
    ];
    for (const bad of malicious) {
      expect(() => validateColumnMappingShape(
        { vendorColumn: bad, vendorType: "integer", k9oField: "userId", nullable: false },
        PG_KNOWN,
      )).toThrow();
      expect(() => validateColumnMappingShape(
        { vendorColumn: "user_id", vendorType: "integer", k9oField: bad, nullable: false },
        PG_KNOWN,
      )).toThrow();
    }
  });

  test("negative controls: valid ASCII identifiers still accept", () => {
    expect(() => validateColumnMappingShape(
      { vendorColumn: "prod", vendorType: "integer", k9oField: "prod", nullable: false },
      PG_KNOWN,
    )).not.toThrow();
  });
});
