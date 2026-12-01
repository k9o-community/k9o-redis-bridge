/**
 * k9o-redis-bridge — write-back via RESP commands.
 *
 * Operations dispatched as RESP command tuples (NOT SQL). Discriminated union
 * mirrors common Redis command shapes:
 *   SET key value [EX seconds]
 *   HSET key field1 value1 field2 value2 ...
 *   JSON.SET key $ value
 *   DEL key
 *   EXPIRE key seconds
 */

import {
  resolveConflict as sharedResolveConflict,
  buildAuditLedgerRow as sharedBuildAuditLedgerRow,
  type AuditLedgerRow, type WriteBackRequest, type ConflictResolution, type WriteOutcome,
} from "./shared/index.ts";
import { stackDocumentToRedisRow, validateRedisTableMapping, substituteKeyPattern, type TableMapping } from "./schema-mapper.ts";

export type { ConflictResolution, WriteOutcome };
export type RedisWriteOutcome = WriteOutcome;
export type RedisWriteBackRequest = Omit<WriteBackRequest, "vendorTargetFqn"> & {
  vendorTargetFqn: string; mapping: TableMapping;
};

export function resolveConflict(req: RedisWriteBackRequest): ConflictResolution {
  return sharedResolveConflict(req);
}

export type RedisCommand =
  | { kind: "set"; key: string; value: string; ex?: number }
  | { kind: "hset"; key: string; fields: Record<string, string | null> }
  | { kind: "json_set"; key: string; path: string; value: string }
  | { kind: "del"; key: string }
  | { kind: "expire"; key: string; seconds: number };

export function buildSetCommand(mapping: TableMapping, document: Record<string, unknown>, primaryKeyValues: Record<string, unknown>): RedisCommand {
  validateRedisTableMapping(mapping);
  const key = substituteKeyPattern(mapping.vendorTableFqn, primaryKeyValues);
  // Pick the first non-PK column's value as the SET value (string-typed mappings only)
  const pkSet = new Set(mapping.primaryKey);
  const valueCol = mapping.columns.find(c => !pkSet.has(c.vendorColumn) && c.vendorType === "string");
  if (!valueCol) throw new Error("buildSetCommand: mapping has no string-typed non-PK column for SET value");
  const row = stackDocumentToRedisRow(document, mapping);
  const value = row[valueCol.vendorColumn] ?? "";
  return { kind: "set", key, value };
}

export function buildHsetCommand(mapping: TableMapping, document: Record<string, unknown>, primaryKeyValues: Record<string, unknown>): RedisCommand {
  validateRedisTableMapping(mapping);
  const key = substituteKeyPattern(mapping.vendorTableFqn, primaryKeyValues);
  const row = stackDocumentToRedisRow(document, mapping);
  const pkSet = new Set(mapping.primaryKey);
  const fields: Record<string, string | null> = {};
  for (const col of mapping.columns) {
    if (!pkSet.has(col.vendorColumn) && col.vendorColumn in row) {
      fields[col.vendorColumn] = row[col.vendorColumn] ?? null;
    }
  }
  if (Object.keys(fields).length === 0) throw new Error("buildHsetCommand: no non-PK fields to set");
  return { kind: "hset", key, fields };
}

export function buildJsonSetCommand(mapping: TableMapping, document: Record<string, unknown>, primaryKeyValues: Record<string, unknown>): RedisCommand {
  validateRedisTableMapping(mapping);
  const key = substituteKeyPattern(mapping.vendorTableFqn, primaryKeyValues);
  return { kind: "json_set", key, path: "$", value: JSON.stringify(document) };
}

export function buildDelCommand(mapping: TableMapping, primaryKeyValues: Record<string, unknown>): RedisCommand {
  validateRedisTableMapping(mapping);
  const key = substituteKeyPattern(mapping.vendorTableFqn, primaryKeyValues);
  return { kind: "del", key };
}

export function buildExpireCommand(mapping: TableMapping, primaryKeyValues: Record<string, unknown>, seconds: number): RedisCommand {
  validateRedisTableMapping(mapping);
  const key = substituteKeyPattern(mapping.vendorTableFqn, primaryKeyValues);
  if (!Number.isInteger(seconds) || seconds < 0) throw new Error("buildExpireCommand: seconds must be non-negative integer");
  return { kind: "expire", key, seconds };
}

export function stringifyCommand(cmd: RedisCommand): string {
  switch (cmd.kind) {
    case "set": return `SET ${cmd.key} <value>${cmd.ex ? ` EX ${cmd.ex}` : ""}`;
    case "hset": return `HSET ${cmd.key} ${Object.keys(cmd.fields).join(" ")}`;
    case "json_set": return `JSON.SET ${cmd.key} ${cmd.path}`;
    case "del": return `DEL ${cmd.key}`;
    case "expire": return `EXPIRE ${cmd.key} ${cmd.seconds}`;
    default: { const _ex: never = cmd; void _ex; return ""; }
  }
}

export function buildAuditLedgerRow(
  bridgeId: string, targetTableFqn: string, op: string,
  outcome: RedisWriteOutcome, resolution: string,
  actor: { role: string; endUserId: string },
  options?: { vendorPosition?: string; notes?: string; nowMs?: number },
): AuditLedgerRow {
  return sharedBuildAuditLedgerRow(bridgeId, targetTableFqn, op, outcome, resolution, actor, options);
}
