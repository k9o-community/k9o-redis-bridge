import { describe, expect, test, beforeEach } from "bun:test";
import { validateConnectionString, validateStreamPrefix, validateBridgeConfig, redactConnectionString } from "../src/auth.ts";
import { canonicalRedisType, defaultStackType, validateRedisTableMapping, substituteKeyPattern, redisRowToStackDocument, stackDocumentToRedisRow, type TableMapping } from "../src/schema-mapper.ts";
import { parseStreamEntryId, streamEntryIdToPosition, extractRedisPosition, classifyKeyspaceEvent, normaliseRedisEnvelope, extractBeforeAfterDelta, type RedisCdcEnvelope } from "../src/cdc.ts";
import { buildSetCommand, buildHsetCommand, buildJsonSetCommand, buildDelCommand, buildExpireCommand, stringifyCommand, resolveConflict, buildAuditLedgerRow } from "../src/writer.ts";
import { install, addConflictPolicy, handleCdcTick, runWriteBack, uninstall, resetAll } from "../src/main.ts";
import { ExplicitMergeUnsupportedError, UnknownConflictStrategyError } from "../src/shared/index.ts";

const mapping: TableMapping = {
  bridgeId: "b1", collectionSlug: "users", vendorTableFqn: "user:{id}",
  columns: [
    { vendorColumn: "id", vendorType: "string", k9oField: "id", nullable: false },
    { vendorColumn: "name", vendorType: "string", k9oField: "name", nullable: false },
    { vendorColumn: "email", vendorType: "string", k9oField: "email", nullable: false },
    { vendorColumn: "metadata", vendorType: "json", k9oField: "metadata", nullable: true },
  ],
  primaryKey: ["id"],
};

const config = {
  bridgeId: "b1", connectionString: "rediss://default:pass@redis.example.com:6379/0",
  streamPrefix: "k9o:cdc:b1", authMode: "acl" as const, topology: "single" as const,
};

describe("auth", () => {
  test("validateConnectionString protocols", () => {
    expect(() => validateConnectionString("redis://h:6379")).not.toThrow();
    expect(() => validateConnectionString("rediss://h:6379/0")).not.toThrow();
    expect(() => validateConnectionString("redis+sentinel://h:26379")).not.toThrow();
    expect(() => validateConnectionString("redis+cluster://h:6379")).not.toThrow();
    expect(() => validateConnectionString("")).toThrow();
    expect(() => validateConnectionString("http://h")).toThrow();
  });

  test("validateStreamPrefix", () => {
    expect(() => validateStreamPrefix("k9o:cdc:b1")).not.toThrow();
    expect(() => validateStreamPrefix("ns_prefix")).not.toThrow();
    expect(() => validateStreamPrefix("")).toThrow();
    expect(() => validateStreamPrefix("Has-Case")).toThrow();
    expect(() => validateStreamPrefix("a".repeat(65))).toThrow();
  });

  test("validateBridgeConfig happy", () => {
    expect(() => validateBridgeConfig(config)).not.toThrow();
  });

  test("redactConnectionString masks password", () => {
    const r = redactConnectionString("rediss://default:secret@h:6379");
    expect(r).toContain("****");
    expect(r).not.toContain("secret");
    expect(redactConnectionString("")).toBe("");
    expect(redactConnectionString("garbage")).toContain("unparseable");
  });
});

describe("schema-mapper", () => {
  test("canonicalRedisType + aliases", () => {
    expect(canonicalRedisType("hash")).toBe("hash");
    expect(canonicalRedisType("str")).toBe("string");
    expect(canonicalRedisType("zset")).toBe("sorted_set");
    expect(canonicalRedisType("hll")).toBe("hyperloglog");
    expect(canonicalRedisType("foo")).toBe("unknown");
  });

  test("defaultStackType — hash/json/list/set → object; string/bitmap → string", () => {
    expect(defaultStackType("string")).toBe("string");
    expect(defaultStackType("hash")).toBe("object");
    expect(defaultStackType("json")).toBe("object");
    expect(defaultStackType("list")).toBe("object");
    expect(defaultStackType("set")).toBe("object");
    expect(defaultStackType("sorted_set")).toBe("object");
    expect(defaultStackType("hyperloglog")).toBe("number");
    expect(defaultStackType("bitmap")).toBe("string");
  });

  test("validateRedisTableMapping key-pattern + placeholder requirement", () => {
    expect(() => validateRedisTableMapping(mapping)).not.toThrow();
    expect(() => validateRedisTableMapping({ ...mapping, vendorTableFqn: "user:5" })).toThrow(/placeholder/);
    expect(() => validateRedisTableMapping({ ...mapping, vendorTableFqn: "BAD{id}" })).toThrow();
  });

  test("substituteKeyPattern fills placeholders", () => {
    expect(substituteKeyPattern("user:{id}", { id: 5 })).toBe("user:5");
    expect(substituteKeyPattern("ns:{tenant}:doc:{id}", { tenant: "acme", id: "abc" })).toBe("ns:acme:doc:abc");
    expect(() => substituteKeyPattern("user:{id}", {})).toThrow(/placeholder/);
  });

  test("row→document + reverse", () => {
    const doc = redisRowToStackDocument({ id: "5", name: "Alice", email: "a@x", metadata: '{"k":"v"}' }, mapping);
    expect(doc.name).toBe("Alice");
    expect(doc.metadata).toEqual({ k: "v" });
    const row = stackDocumentToRedisRow({ id: "5", name: "Bob", email: "b@x", metadata: { x: 1 } }, mapping);
    expect(row.metadata).toBe('{"x":1}');
  });
});

describe("cdc — Streams", () => {
  test("parseStreamEntryId + streamEntryIdToPosition monotone", () => {
    const { ms, seq } = parseStreamEntryId("1700000000000-0");
    expect(ms).toBe(1700000000000n);
    expect(seq).toBe(0n);
    const a = streamEntryIdToPosition("1700000000000-0");
    const b = streamEntryIdToPosition("1700000000000-5");
    const c = streamEntryIdToPosition("1700000000001-0");
    expect(a.numeric < b.numeric).toBe(true);
    expect(b.numeric < c.numeric).toBe(true);
    expect(a.kind).toBe("redis-stream-id");
    expect(() => parseStreamEntryId("malformed")).toThrow();
  });

  test("classifyKeyspaceEvent", () => {
    expect(classifyKeyspaceEvent("set")).toBe("c");
    expect(classifyKeyspaceEvent("hset")).toBe("c");
    expect(classifyKeyspaceEvent("xadd")).toBe("c");
    expect(classifyKeyspaceEvent("del")).toBe("d");
    expect(classifyKeyspaceEvent("expired")).toBe("d");
    expect(classifyKeyspaceEvent("expire")).toBe("u");
    expect(classifyKeyspaceEvent("rename")).toBe("u");
    expect(classifyKeyspaceEvent("flushall")).toBe("unknown");
  });

  const env = (op: "c" | "u" | "d", entryId: string, row: Record<string, string | null> | null): RedisCdcEnvelope => ({
    op,
    source: { streamKey: "k9o:cdc:b1:stream", entryId, tsMs: 1700000000000, affectedKey: `user:${row?.id ?? "?"}`, table: "user:{id}" },
    before: op === "d" ? row : null,
    after: op === "d" ? null : row,
    receivedAtMs: 1700000001000,
  });

  test("normaliseRedisEnvelope", () => {
    const r = normaliseRedisEnvelope(env("c", "1700000000000-0", { id: "5", name: "Alice", email: "a@x", metadata: null }), new Map([[mapping.vendorTableFqn, mapping]]));
    expect(r?.op).toBe("c");
    expect(r?.tableFqn).toBe("user:{id}");
    expect(r?.affectedKey).toBe("user:5");
    expect(r?.document?.name).toBe("Alice");
  });

  test("extractRedisPosition + unmapped null + delta", () => {
    const e = env("c", "1700000000000-0", { id: "1", name: "x", email: "y", metadata: null });
    expect(extractRedisPosition(e).kind).toBe("redis-stream-id");
    e.source.table = "other:{x}";
    expect(normaliseRedisEnvelope(e, new Map([[mapping.vendorTableFqn, mapping]]))).toBeNull();
    const upd: RedisCdcEnvelope = {
      op: "u",
      source: { streamKey: "s", entryId: "1700000000000-1", tsMs: 1700000000000, affectedKey: "user:5", table: "user:{id}" },
      before: { id: "5", name: "Old", email: "a@x", metadata: null },
      after: { id: "5", name: "New", email: "a@x", metadata: null },
      receivedAtMs: 1700000001000,
    };
    const delta = extractBeforeAfterDelta(upd, mapping);
    expect("name" in delta).toBe(true);
  });
});

describe("writer — RedisCommand discriminated union", () => {
  test("SET picks first string non-PK column value", () => {
    const stringMapping: TableMapping = {
      ...mapping, columns: [
        { vendorColumn: "id", vendorType: "string", k9oField: "id", nullable: false },
        { vendorColumn: "value", vendorType: "string", k9oField: "value", nullable: false },
      ],
    };
    const cmd = buildSetCommand(stringMapping, { id: "5", value: "the-value" }, { id: "5" });
    expect(cmd.kind).toBe("set");
    if (cmd.kind === "set") {
      expect(cmd.key).toBe("user:5");
      expect(cmd.value).toBe("the-value");
    }
  });

  test("HSET emits all non-PK fields", () => {
    const cmd = buildHsetCommand(mapping, { id: "5", name: "Alice", email: "a@x", metadata: { k: "v" } }, { id: "5" });
    expect(cmd.kind).toBe("hset");
    if (cmd.kind === "hset") {
      expect(cmd.key).toBe("user:5");
      expect(cmd.fields.name).toBe("Alice");
      expect("id" in cmd.fields).toBe(false);
    }
  });

  test("JSON.SET serialises full document", () => {
    const cmd = buildJsonSetCommand(mapping, { id: "5", name: "Alice", email: "a@x", metadata: null }, { id: "5" });
    expect(cmd.kind).toBe("json_set");
    if (cmd.kind === "json_set") {
      expect(cmd.key).toBe("user:5");
      expect(cmd.path).toBe("$");
      expect(JSON.parse(cmd.value).name).toBe("Alice");
    }
  });

  test("DEL + EXPIRE", () => {
    const del = buildDelCommand(mapping, { id: "99" });
    expect(del.kind).toBe("del");
    if (del.kind === "del") expect(del.key).toBe("user:99");
    const exp = buildExpireCommand(mapping, { id: "99" }, 3600);
    expect(exp.kind).toBe("expire");
    if (exp.kind === "expire") expect(exp.seconds).toBe(3600);
    expect(() => buildExpireCommand(mapping, { id: "99" }, -1)).toThrow();
  });

  test("stringifyCommand each kind", () => {
    expect(stringifyCommand(buildDelCommand(mapping, { id: "5" }))).toBe("DEL user:5");
    expect(stringifyCommand(buildExpireCommand(mapping, { id: "5" }, 60))).toBe("EXPIRE user:5 60");
    expect(stringifyCommand(buildHsetCommand(mapping, { id: "5", name: "x", email: "y", metadata: null }, { id: "5" }))).toContain("HSET user:5");
  });

  test("resolveConflict + audit", () => {
    const r = resolveConflict({
      op: "update", vendorTargetFqn: "user:{id}", mapping,
      document: { id: "1", name: "x", email: "a@x", metadata: null }, primaryKeyValues: { id: "1" },
      vendorPreImage: { id: "1", name: "y", email: "a@x", metadata: null },
      actorRole: "x", endUserId: "y",
    });
    expect(r.decision).toBe("proceed");
    const row = buildAuditLedgerRow("b1", "user:{id}", "create",
      { kind: "applied", statement: "HSET", rowsAffected: 1 }, "stack_won",
      { role: "x", endUserId: "y" }, { vendorPosition: "1700000000000-0" });
    expect(row.vendor_position).toBe("1700000000000-0");
  });
});

describe("main", () => {
  beforeEach(() => resetAll());
  test("install + tick + writeback + uninstall", () => {
    install(config, [mapping]);
    const r = handleCdcTick("b1", [
      { op: "c", source: { streamKey: "s", entryId: "1700000000000-0", tsMs: 1700000000000, affectedKey: "user:1", table: "user:{id}" }, before: null, after: { id: "1", name: "x", email: "y", metadata: null }, receivedAtMs: 1700000001000 },
    ]);
    expect(r.events.length).toBe(1);
    const w = runWriteBack("b1", { op: "create", vendorTargetFqn: "user:{id}", mapping, document: { id: "5", name: "A", email: "a@x", metadata: null }, primaryKeyValues: { id: "5" }, vendorPreImage: null, actorRole: "x", endUserId: "y" }, "hset");
    expect(w.command?.kind).toBe("hset");
    expect(uninstall("b1")).toBe(true);
  });

  const wbReq = (over: Record<string, unknown> = {}) => ({
    op: "update" as const, vendorTargetFqn: "user:{id}", mapping,
    document: { id: "5", name: "A", email: "a@x", metadata: null, ts: "2024-01-01T00:00:00Z" },
    primaryKeyValues: { id: "5" },
    vendorPreImage: { id: "5", name: "B", email: "b@x", metadata: null, vts: "2025-01-01T00:00:00Z" },
    actorRole: "x", endUserId: "y", ...over,
  });

  test("write-back builds a command and reports kind built with no rowsAffected", () => {
    install(config, [mapping]);
    const w = runWriteBack("b1", wbReq());
    expect(w.outcome.kind).toBe("built");
    expect(w.outcome.rowsAffected).toBeUndefined();
    expect(w.outcome.statement).toContain("HSET");
    expect(w.auditRow.outcome_kind).toBe("built");
    expect(w.auditRow.rows_affected).toBe(0);
  });

  test("a policy registered with addConflictPolicy applies to write-back", () => {
    install(config, [mapping]);
    addConflictPolicy("b1", "user:{id}", { strategy: "vector_clock", stackTsField: "ts", vendorTsField: "vts" });
    const w = runWriteBack("b1", wbReq());
    expect(w.outcome.kind).toBe("skipped");
    expect(w.command).toBeUndefined();
    expect(w.auditRow.resolution).toBe("vendor_won");
  });

  test("a registered explicit_merge policy is refused", () => {
    install(config, [mapping]);
    addConflictPolicy("b1", "user:{id}", { strategy: "explicit_merge" });
    expect(() => runWriteBack("b1", wbReq())).toThrow(ExplicitMergeUnsupportedError);
  });

  test("a registered policy with an unknown strategy is refused", () => {
    install(config, [mapping]);
    addConflictPolicy("b1", "user:{id}", { strategy: "nope" });
    expect(() => runWriteBack("b1", wbReq())).toThrow(UnknownConflictStrategyError);
  });

  test("txCount is 0 because stream entries carry no transaction id", () => {
    install(config, [mapping]);
    const r = handleCdcTick("b1", [
      { op: "c", source: { streamKey: "s", entryId: "1700000000000-0", tsMs: 1700000000000, affectedKey: "user:1", table: "user:{id}" }, before: null, after: { id: "1", name: "x", email: "y", metadata: null }, receivedAtMs: 1700000001000 },
    ]);
    expect(r.txCount).toBe(0);
  });
});
