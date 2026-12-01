/**
 * k9o-redis-bridge — orchestration.
 */

import { type Position, processConsumerTick, comparePositions, withRegisteredPolicy } from "./shared/index.ts";
import { type BridgeConnectionConfig, validateBridgeConfig, redactConnectionString } from "./auth.ts";
import { type TableMapping } from "./schema-mapper.ts";
import { type RedisCdcEnvelope, type NormalisedRedisCdcEvent, normaliseRedisEnvelope, extractRedisPosition } from "./cdc.ts";
import { type RedisWriteBackRequest, type RedisWriteOutcome, type RedisCommand, resolveConflict, buildSetCommand, buildHsetCommand, buildJsonSetCommand, buildDelCommand, stringifyCommand, buildAuditLedgerRow } from "./writer.ts";

export type InstalledBridge = {
  config: BridgeConnectionConfig;
  mappings: Map<string, TableMapping>;
  conflictPolicies: Map<string, { strategy: string; stackTsField?: string; vendorTsField?: string }>;
  lastConfirmedPosition: Position;
};

const installed = new Map<string, InstalledBridge>();

export function install(config: Partial<BridgeConnectionConfig>, initialMappings: readonly TableMapping[] = []): InstalledBridge {
  validateBridgeConfig(config);
  const bridge: InstalledBridge = {
    config, mappings: new Map(initialMappings.map(m => [m.vendorTableFqn, m])),
    conflictPolicies: new Map(),
    lastConfirmedPosition: { kind: "redis-stream-id", raw: "", numeric: 0n },
  };
  installed.set(config.bridgeId, bridge);
  return bridge;
}

export function addTableMapping(bridgeId: string, mapping: TableMapping): void {
  const bridge = installed.get(bridgeId);
  if (!bridge) throw new Error(`bridge "${bridgeId}" not installed`);
  bridge.mappings.set(mapping.vendorTableFqn, mapping);
}

export function addConflictPolicy(bridgeId: string, tableFqn: string, policy: { strategy: string; stackTsField?: string; vendorTsField?: string }): void {
  const bridge = installed.get(bridgeId);
  if (!bridge) throw new Error(`bridge "${bridgeId}" not installed`);
  bridge.conflictPolicies.set(tableFqn, policy);
}

export function handleCdcTick(bridgeId: string, envelopes: readonly RedisCdcEnvelope[]): { events: NormalisedRedisCdcEvent[]; advancedToPosition: Position; txCount: number } {
  const bridge = installed.get(bridgeId);
  if (!bridge) throw new Error(`bridge "${bridgeId}" not installed`);
  // Stream entries carry no transaction id, so no extractTxId is passed and
  // txCount stays 0.
  const result = processConsumerTick(envelopes, (env) => normaliseRedisEnvelope(env, bridge.mappings), extractRedisPosition);
  if (comparePositions(result.advancedToPosition, bridge.lastConfirmedPosition) > 0) {
    bridge.lastConfirmedPosition = result.advancedToPosition;
  }
  return result;
}

/**
 * runWriteBack — resolves the conflict (applying any policy registered with
 * addConflictPolicy) and builds the Redis command. Nothing is sent to Redis
 * here, so the outcome is "built" with the command text and no rowsAffected.
 * An "explicit_merge" policy throws ExplicitMergeUnsupportedError.
 */
export function runWriteBack(bridgeId: string, req: RedisWriteBackRequest, writeStrategy: "set" | "hset" | "json_set" = "hset"): { outcome: RedisWriteOutcome; command?: RedisCommand; auditRow: ReturnType<typeof buildAuditLedgerRow> } {
  const bridge = installed.get(bridgeId);
  if (!bridge) throw new Error(`bridge "${bridgeId}" not installed`);
  const resolution = resolveConflict(withRegisteredPolicy(bridgeId, bridge.conflictPolicies, req));
  if (resolution.decision === "skip") {
    const outcome: RedisWriteOutcome = { kind: "skipped", reason: resolution.reason };
    const auditRow = buildAuditLedgerRow(bridgeId, req.vendorTargetFqn, req.op, outcome, resolution.resolution, { role: req.actorRole, endUserId: req.endUserId });
    return { outcome, auditRow };
  }
  const docForWrite = resolution.document ?? req.document;
  if (docForWrite === null && req.op !== "delete") {
    const outcome: RedisWriteOutcome = { kind: "skipped", reason: "no document to write" };
    const auditRow = buildAuditLedgerRow(bridgeId, req.vendorTargetFqn, req.op, outcome, resolution.resolution, { role: req.actorRole, endUserId: req.endUserId });
    return { outcome, auditRow };
  }
  let command: RedisCommand;
  if (req.op === "delete") {
    command = buildDelCommand(req.mapping, req.primaryKeyValues);
  } else {
    switch (writeStrategy) {
      case "set": command = buildSetCommand(req.mapping, docForWrite!, req.primaryKeyValues); break;
      case "hset": command = buildHsetCommand(req.mapping, docForWrite!, req.primaryKeyValues); break;
      case "json_set": command = buildJsonSetCommand(req.mapping, docForWrite!, req.primaryKeyValues); break;
    }
  }
  const outcome: RedisWriteOutcome = { kind: "built", statement: stringifyCommand(command) };
  const auditRow = buildAuditLedgerRow(bridgeId, req.vendorTargetFqn, req.op, outcome, resolution.resolution, { role: req.actorRole, endUserId: req.endUserId });
  return { outcome, command, auditRow };
}

export function uninstall(bridgeId: string): boolean { return installed.delete(bridgeId); }
export function resetAll(): void { installed.clear(); }
export { redactConnectionString };
