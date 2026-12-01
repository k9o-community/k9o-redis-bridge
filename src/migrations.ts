/**
 * redis-bridge — Kilimanjaro-stack-side bridge-state migration helpers.
 *
 * All Pattern I bridges consume the canonical 5-table bridge-state schema
 * from the MigrationDdl module in src/shared. Each bridge re-exports the emission
 * helpers for operator-side migration tooling consumption.
 *
 * Operators run `getCanonicalBridgeStateDdlUp()` against the Kilimanjaro Postgres
 * instance (where bridge state lives) once per Bridge install; reverse via
 * `getCanonicalBridgeStateDdlDown()` on uninstall.
 */

import {
  PostgresDdlEmitter,
  emitAllBridgeTablesUp,
  emitAllBridgeTablesDown,
  ALL_BRIDGE_TABLES,
  BRIDGE_CONNECTIONS_SPEC,
  BRIDGE_SYNC_STATE_SPEC,
  BRIDGE_SCHEMA_MAPPINGS_SPEC,
  BRIDGE_CONFLICT_RESOLUTION_POLICIES_SPEC,
  BRIDGE_AUDIT_LEDGER_SPEC,
  type DdlEmitter,
  type MigrationTableSpec,
} from "./shared/index.ts";

export {
  ALL_BRIDGE_TABLES,
  BRIDGE_CONNECTIONS_SPEC,
  BRIDGE_SYNC_STATE_SPEC,
  BRIDGE_SCHEMA_MAPPINGS_SPEC,
  BRIDGE_CONFLICT_RESOLUTION_POLICIES_SPEC,
  BRIDGE_AUDIT_LEDGER_SPEC,
  type DdlEmitter,
  type MigrationTableSpec,
};

/**
 * getCanonicalBridgeStateDdlUp — emit complete UP migration for Kilimanjaro-stack-side
 * bridge-state tables (defaults to Postgres-compatible emitter).
 */
export function getCanonicalBridgeStateDdlUp(emitter: DdlEmitter = new PostgresDdlEmitter()): string {
  return emitAllBridgeTablesUp(emitter);
}

/**
 * getCanonicalBridgeStateDdlDown — emit complete DOWN migration.
 */
export function getCanonicalBridgeStateDdlDown(emitter: DdlEmitter = new PostgresDdlEmitter()): string {
  return emitAllBridgeTablesDown(emitter);
}
