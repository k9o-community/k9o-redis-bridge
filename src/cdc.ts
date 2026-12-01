/**
 * k9o-redis-bridge — Streams CDC envelope normalisation.
 *
 * Source: Redis Streams entries. App-side publishes via XADD; bridge consumes via
 * XREAD (or XREADGROUP for consumer-group semantics with at-least-once delivery).
 *
 * Stream entry id: "ms-seq" format (e.g. "1700000000000-0"); monotone across
 * stream (ms part is wall-clock ms; seq disambiguates within same ms).
 *
 *   Position cursor: Stream entry id → pack to BigInt as (ms << 16) | seq;
 *   sufficient for 65535 entries per ms (effective max throughput).
 *
 * Alternative: keyspace notifications (PSUBSCRIBE __keyspace@*__:pattern) when
 * Streams not configured; lower fidelity (no payload; just key + event name).
 */

import {
  type Position, type CdcOp, deepEqual,
} from "./shared/index.ts";
import { redisRowToStackDocument, type TableMapping } from "./schema-mapper.ts";

export type RedisCdcSource = {
  /** Stream key the entry came from */
  streamKey: string;
  /** Stream entry id "ms-seq" */
  entryId: string;
  /** Wall-clock ms (parsed from entryId ms part) */
  tsMs: number;
  /** Affected Redis key (the actual key the entry describes) */
  affectedKey: string;
  /** Logical table name (key-pattern fqn) */
  table: string;
};

export type RedisCdcEnvelope = {
  op: CdcOp;
  source: RedisCdcSource;
  /** Pre-value (delete + update before; null if not captured) */
  before: Record<string, string | null> | null;
  /** Post-value (insert + update after; null on delete) */
  after: Record<string, string | null> | null;
  receivedAtMs: number;
};

export type NormalisedRedisCdcEvent = {
  op: CdcOp;
  tableFqn: string;
  entryId: string;
  commitTsMs: number;
  affectedKey: string;
  document: Record<string, unknown> | null;
  primaryKeyValues: Record<string, unknown>;
  receivedAtMs: number;
};

/**
 * parseStreamEntryId — split "ms-seq" into numeric parts.
 */
export function parseStreamEntryId(id: string): { ms: bigint; seq: bigint } {
  const parts = id.split("-");
  if (parts.length !== 2) {
    throw new Error(`parseStreamEntryId: malformed "${id}" (expected "ms-seq")`);
  }
  const ms = BigInt(parts[0] ?? "0");
  const seq = BigInt(parts[1] ?? "0");
  return { ms, seq };
}

/**
 * streamEntryIdToPosition — pack entry id into Position.
 *
 * Layout: high-48 = ms (wall-clock ms; fits past year 2150); low-16 = seq
 * (sufficient for 65535 entries per ms).
 */
export function streamEntryIdToPosition(entryId: string): Position {
  if (!entryId) return { kind: "redis-stream-id", raw: "", numeric: 0n };
  const { ms, seq } = parseStreamEntryId(entryId);
  const numeric = (ms << 16n) | (seq & 0xFFFFn);
  return { kind: "redis-stream-id", raw: entryId, numeric };
}

export function extractRedisPosition(env: RedisCdcEnvelope): Position {
  return streamEntryIdToPosition(env.source.entryId);
}

/**
 * classifyKeyspaceEvent — convert keyspace notification event name to CdcOp.
 *
 *   "set" / "hset" / "sadd" / "zadd" / "xadd" / "rpush" / "lpush" → "c" (or "u")
 *   "del" / "expire" / "expired" → "d"
 *   "hdel" / "srem" / "zrem" / "lpop" / "rpop" → "d" (partial)
 */
export function classifyKeyspaceEvent(event: string): CdcOp {
  const e = event.toLowerCase();
  if (["del", "expired", "evicted"].includes(e)) return "d";
  if (["set", "hset", "hmset", "sadd", "zadd", "xadd", "rpush", "lpush", "json.set"].includes(e)) return "c";
  if (["expire", "rename", "incrby", "decrby", "hincrby"].includes(e)) return "u";
  return "unknown";
}

export function normaliseRedisEnvelope(
  env: RedisCdcEnvelope, mappings: ReadonlyMap<string, TableMapping>,
): NormalisedRedisCdcEvent | null {
  const mapping = mappings.get(env.source.table);
  if (!mapping) return null;
  const rowSource = env.op === "d" ? env.before : env.after;
  const document = rowSource ? redisRowToStackDocument(rowSource, mapping) : null;
  // PK values extracted via key-pattern parser at higher level; here we just
  // surface the PK fields that appear in rowSource (set by extraction logic).
  const primaryKeyValues: Record<string, unknown> = {};
  if (rowSource) {
    for (const pkCol of mapping.primaryKey) {
      const colMap = mapping.columns.find(c => c.vendorColumn === pkCol);
      if (colMap && pkCol in rowSource) {
        primaryKeyValues[colMap.k9oField] = document?.[colMap.k9oField] ?? null;
      }
    }
  }
  return {
    op: env.op, tableFqn: env.source.table,
    entryId: env.source.entryId, commitTsMs: env.source.tsMs,
    affectedKey: env.source.affectedKey,
    document, primaryKeyValues, receivedAtMs: env.receivedAtMs,
  };
}

export function extractBeforeAfterDelta(env: RedisCdcEnvelope, mapping: TableMapping): Record<string, { before: unknown; after: unknown }> {
  if (env.op !== "u" || !env.before || !env.after) return {};
  const delta: Record<string, { before: unknown; after: unknown }> = {};
  const beforeDoc = redisRowToStackDocument(env.before, mapping);
  const afterDoc = redisRowToStackDocument(env.after, mapping);
  const allFields = new Set<string>([...Object.keys(beforeDoc), ...Object.keys(afterDoc)]);
  for (const field of allFields) {
    if (!deepEqual(beforeDoc[field], afterDoc[field])) {
      delta[field] = { before: beforeDoc[field], after: afterDoc[field] };
    }
  }
  return delta;
}
