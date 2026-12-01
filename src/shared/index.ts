// Names the bridge uses from the shared modules in this directory.

export {
  type Position,
  comparePositions,
  processConsumerTick,
  type CdcOp,
} from "./cdc-consumer.ts";

export {
  type WriteBackRequest,
  type ConflictResolution,
  resolveConflict,
  withRegisteredPolicy,
  ExplicitMergeUnsupportedError,
  UnknownConflictStrategyError,
} from "./writer-conflict.ts";

export {
  type StackType,
  type ColumnMapping,
  type TableMapping,
  canonicaliseTypeName,
  validateTableMappingShape,
  mapRowToDocument,
  mapDocumentToRow,
} from "./schema-mapper-helpers.ts";

export {
  validateBridgeIdentifier,
} from "./bridge-credential.ts";

export {
  type WriteOutcome,
  type AuditLedgerRow,
  buildAuditLedgerRow,
} from "./audit-emit.ts";

export {
  deepEqual,
} from "./deep-equal.ts";

export {
  type MigrationTableSpec,
  type DdlEmitter,
  BRIDGE_CONNECTIONS_SPEC,
  BRIDGE_SYNC_STATE_SPEC,
  BRIDGE_SCHEMA_MAPPINGS_SPEC,
  BRIDGE_CONFLICT_RESOLUTION_POLICIES_SPEC,
  BRIDGE_AUDIT_LEDGER_SPEC,
  ALL_BRIDGE_TABLES,
  PostgresDdlEmitter,
  emitAllBridgeTablesUp,
  emitAllBridgeTablesDown,
} from "./migration-ddl.ts";
