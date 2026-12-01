// Copy of @k9o-ext/bridge-shared 1.2.3 at b7f579e (one source). Do not edit here.
/**
 * writer-conflict — vendor-agnostic conflict-resolution strategy registry.
 *
 * Pattern I write-back path: Stack-side document changes flow back to the
 * vendor side. Conflict resolution is per-mapping (operator-configured) via
 * the per-Bridge conflict-policy table.
 *
 * Strategies at v1.0.0 (lifted from k9o-postgres-bridge
 * writer.ts; vendor-agnostic verbatim):
 *
 *   "last_write_wins" — UPDATE wins regardless of vendor state; simplest,
 *                       suitable for collection-of-truth-on-Stack-side
 *                       workloads.
 *   "vector_clock"    — Compare Stack-side timestamp vs vendor pre-image
 *                       timestamp; later wins; ties prefer vendor (convergent
 *                       at vendor side).
 *   "explicit_merge"  — Operator-supplied per-field merge function; for each
 *                       conflicting field, the resolution rule decides.
 *                       No merge function can be supplied through this API,
 *                       so resolveConflict refuses it with
 *                       ExplicitMergeUnsupportedError rather than behaving
 *                       as last_write_wins.
 */

export type ConflictStrategy = "last_write_wins" | "vector_clock" | "explicit_merge";

/** Operator-configured conflict policy per mapping. */
export type ConflictPolicy = {
  bridgeId: string;
  /** Vendor-side target identifier (e.g. "schema.table" for SQL, "db.collection" for Mongo) */
  vendorTargetFqn: string;
  strategy: ConflictStrategy;
  /** For "vector_clock": which Stack field carries the Stack-side updated-at timestamp */
  stackTsField?: string;
  /** For "vector_clock": which vendor field carries the canonical updated-at */
  vendorTsField?: string;
};

/** Generic write-back request shape. */
export type WriteBackRequest = {
  op: "create" | "update" | "delete";
  vendorTargetFqn: string;
  /** Conflict policy (if absent, defaults to "last_write_wins") */
  policy?: ConflictPolicy;
  /** Stack-side document (post-state for create/update; null for delete) */
  document: Record<string, unknown> | null;
  /** Primary key values — required for update/delete */
  primaryKeyValues: Record<string, unknown>;
  /** Vendor-side pre-image at the time of write — null when not available */
  vendorPreImage: Record<string, unknown> | null;
  /** Actor identity propagating across the boundary (PROJECT_END_USER tier per IAK) */
  actorRole: string;
  endUserId: string;
};

/** Outcome of conflict resolution (before the actual write executes). */
export type ConflictResolution = {
  decision: "proceed" | "skip";
  resolution: "stack_won" | "vendor_won" | "merged" | "no_conflict";
  document: Record<string, unknown> | null;
  reason: string;
};

/** Thrown when a policy selects "explicit_merge", which this module cannot run. */
export class ExplicitMergeUnsupportedError extends Error {
  readonly vendorTargetFqn: string;
  constructor(vendorTargetFqn: string) {
    super(
      `explicit_merge is not supported (target "${vendorTargetFqn}"): no merge function can be supplied; use last_write_wins or vector_clock`,
    );
    this.name = "ExplicitMergeUnsupportedError";
    this.vendorTargetFqn = vendorTargetFqn;
  }
}

/** Thrown when a registered policy names a strategy that does not exist. */
export class UnknownConflictStrategyError extends Error {
  readonly strategy: string;
  constructor(strategy: string, vendorTargetFqn: string) {
    super(`unknown conflict strategy "${strategy}" for target "${vendorTargetFqn}"`);
    this.name = "UnknownConflictStrategyError";
    this.strategy = strategy;
  }
}

/** A policy as a Bridge registers it per target (its strategy is untyped text). */
export type RegisteredConflictPolicy = {
  strategy: string;
  stackTsField?: string;
  vendorTsField?: string;
};

const STRATEGIES: ReadonlySet<string> = new Set<ConflictStrategy>([
  "last_write_wins",
  "vector_clock",
  "explicit_merge",
]);

/**
 * withRegisteredPolicy — return the request with the policy registered for
 * its target applied.
 *
 * A policy already on the request wins. Otherwise the policy registered under
 * `req.vendorTargetFqn` is used; with neither, the request is returned as is
 * and resolveConflict defaults to last_write_wins. Throws
 * UnknownConflictStrategyError when the registered strategy is not one of the
 * three known strategies.
 */
export function withRegisteredPolicy<R extends WriteBackRequest>(
  bridgeId: string,
  registry: ReadonlyMap<string, RegisteredConflictPolicy>,
  req: R,
): R {
  if (req.policy) return req;
  const registered = registry.get(req.vendorTargetFqn);
  if (!registered) return req;
  if (!STRATEGIES.has(registered.strategy)) {
    throw new UnknownConflictStrategyError(registered.strategy, req.vendorTargetFqn);
  }
  const policy: ConflictPolicy = {
    bridgeId,
    vendorTargetFqn: req.vendorTargetFqn,
    strategy: registered.strategy as ConflictStrategy,
    ...(registered.stackTsField !== undefined ? { stackTsField: registered.stackTsField } : {}),
    ...(registered.vendorTsField !== undefined ? { vendorTsField: registered.vendorTsField } : {}),
  };
  return { ...req, policy };
}

/**
 * resolveConflict — apply the configured conflict strategy and return the
 * resolution decision.
 *
 * Does NOT execute the write — that's the vendor-specific writer's job. The
 * caller invokes resolveConflict BEFORE the write-back; if `decision = "skip"`,
 * the write doesn't happen.
 *
 * "explicit_merge" throws ExplicitMergeUnsupportedError (even when no
 * pre-image is available), because the API has no way to carry the merge
 * function and a silent fallback would overwrite vendor-side changes.
 */
export function resolveConflict(req: WriteBackRequest): ConflictResolution {
  const strategy: ConflictStrategy = req.policy?.strategy ?? "last_write_wins";

  if (strategy === "explicit_merge") {
    throw new ExplicitMergeUnsupportedError(req.vendorTargetFqn);
  }

  // No pre-image means we can't detect conflict at all — proceed as if no conflict.
  if (!req.vendorPreImage) {
    return {
      decision: "proceed",
      resolution: "no_conflict",
      document: req.document,
      reason: "no pre-image available",
    };
  }

  switch (strategy) {
    case "last_write_wins":
      return {
        decision: "proceed",
        resolution: "stack_won",
        document: req.document,
        reason: "policy=last_write_wins; Stack-side write applied without conflict-check",
      };

    case "vector_clock": {
      const stackField = req.policy?.stackTsField;
      const vendorField = req.policy?.vendorTsField;
      if (!stackField || !vendorField) {
        return {
          decision: "skip",
          resolution: "no_conflict",
          document: null,
          reason: "vector_clock policy missing stackTsField or vendorTsField",
        };
      }
      const stackTsRaw = req.document?.[stackField];
      const vendorTsRaw = req.vendorPreImage[vendorField];
      const stackTs = parseTsToMs(stackTsRaw);
      const vendorTs = parseTsToMs(vendorTsRaw);
      if (stackTs === null || vendorTs === null) {
        return {
          decision: "skip",
          resolution: "no_conflict",
          document: null,
          reason: `vector_clock cannot parse timestamps (stack=${String(stackTsRaw)}, vendor=${String(vendorTsRaw)})`,
        };
      }
      if (stackTs > vendorTs) {
        return {
          decision: "proceed",
          resolution: "stack_won",
          document: req.document,
          reason: `stackTs(${stackTs}) > vendorTs(${vendorTs})`,
        };
      }
      return {
        decision: "skip",
        resolution: "vendor_won",
        document: null,
        reason: `vendorTs(${vendorTs}) >= stackTs(${stackTs}); convergent at vendor`,
      };
    }

    default: {
      const _exhaustive: never = strategy;
      void _exhaustive;
      return {
        decision: "skip",
        resolution: "no_conflict",
        document: null,
        reason: `unknown strategy: ${String(strategy)}`,
      };
    }
  }
}

/** Internal timestamp coercion. Accepts numeric ms or ISO 8601 string. */
function parseTsToMs(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const parsed = Date.parse(v);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
