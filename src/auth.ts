/**
 * k9o-redis-bridge — Redis connection + ACL auth.
 *
 * Connection: redis://[user:password@]host[:port][/db]
 *             rediss:// for TLS
 *             redis+sentinel:// for Sentinel topology
 *             redis+cluster:// for Cluster topology
 *
 * Auth modes:
 *   - acl: Redis ACL (6.0+; username + password)
 *   - password: legacy AUTH password-only (5.x compat)
 *   - tls_client_cert: mTLS via client certificate
 *
 * CDC vehicle: Redis Streams (XADD/XREAD/XREADGROUP) preferred; keyspace
 * notifications fallback (notify-keyspace-events config).
 */

import { validateBridgeIdentifier } from "./shared/index.ts";

export type AuthMode = "acl" | "password" | "tls_client_cert";
export type Topology = "single" | "sentinel" | "cluster";

export type BridgeConnectionConfig = {
  /** Redis connection URL (redis:// / rediss:// / redis+sentinel:// / redis+cluster://) */
  connectionString: string;
  /** Auth mode */
  authMode: AuthMode;
  /** Topology */
  topology: Topology;
  /** Stream key prefix for CDC (e.g. "k9o:cdc:<bridge_id>:") */
  streamPrefix: string;
  /** Bridge identifier */
  bridgeId: string;
};

export function validateConnectionString(s: string): void {
  if (!s) throw new Error("connectionString is empty.");
  let parsed: URL;
  try {
    parsed = new URL(s);
  } catch {
    throw new Error(`connectionString not parseable: ${s.slice(0, 30)}`);
  }
  const proto = parsed.protocol;
  const validProtos = new Set(["redis:", "rediss:", "redis+sentinel:", "redis+cluster:"]);
  if (!validProtos.has(proto)) {
    throw new Error(`connectionString must be redis:// / rediss:// / redis+sentinel:// / redis+cluster://: got ${proto}`);
  }
  if (!parsed.hostname) throw new Error("connectionString missing host.");
}

export function validateStreamPrefix(s: string): void {
  if (!s) throw new Error("streamPrefix is empty.");
  if (s.length > 64) throw new Error("streamPrefix exceeds 64-char limit.");
  if (!/^[a-z0-9][a-z0-9:_.-]*$/.test(s)) {
    throw new Error(`streamPrefix must be lowercase letters/digits/colon/underscore/dot/hyphen: got "${s}".`);
  }
}

export function validateBridgeConfig(c: Partial<BridgeConnectionConfig>): asserts c is BridgeConnectionConfig {
  if (!c.bridgeId) throw new Error("bridgeId is required.");
  validateBridgeIdentifier(c.bridgeId, "bridgeId");
  validateConnectionString(c.connectionString ?? "");
  validateStreamPrefix(c.streamPrefix ?? "");
  c.authMode = c.authMode ?? "acl";
  c.topology = c.topology ?? "single";
}

export function redactConnectionString(s: string): string {
  if (!s) return "";
  try {
    const url = new URL(s);
    if (url.password) url.password = "****";
    return url.toString();
  } catch {
    return "(unparseable connection string)";
  }
}
