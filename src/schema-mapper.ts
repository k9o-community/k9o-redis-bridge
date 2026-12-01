/**
 * k9o-redis-bridge — Redis key-value model schema mapper.
 *
 * Redis has no fixed schema; the "mapping" defines:
 *   1. Key pattern (e.g. "user:{id}" — placeholder substitution)
 *   2. Value encoding (string / hash / list / set / sorted_set / stream / json)
 *   3. Field-to-k9o-field mapping when value is hash/json
 *
 * Redis value types:
 *   string: raw byte string (UTF-8 typical)
 *   hash: field-value pairs (mini Map)
 *   list: ordered queue (LPUSH/RPUSH/LRANGE)
 *   set: unordered unique members (SADD/SMEMBERS)
 *   sorted_set: ordered by score (ZADD/ZRANGE)
 *   stream: append-only log (XADD/XREAD)
 *   json: RedisJSON module (JSON.SET / JSON.GET)
 *   bitmap: bit-level operations on strings
 *   hyperloglog: probabilistic cardinality
 *   geo: geospatial sorted set
 *
 * Bridge represents Redis "table" as a key pattern; "rows" are individual keys.
 */

import {
  type ColumnMapping as SharedColumnMapping,
  type TableMapping as SharedTableMapping,
  type StackType,
  canonicaliseTypeName,
  validateTableMappingShape,
  mapRowToDocument,
  mapDocumentToRow,
} from "./shared/index.ts";

export type RedisType =
  | "string"
  | "hash" | "json"
  | "list" | "set" | "sorted_set"
  | "stream"
  | "bitmap" | "hyperloglog" | "geo"
  | "unknown";

const REDIS_ALIASES: Readonly<Record<string, string>> = {
  "str": "string",
  "zset": "sorted_set",
  "hll": "hyperloglog",
};

const REDIS_KNOWN_SET: ReadonlySet<string> = new Set([
  "string", "hash", "json",
  "list", "set", "sorted_set",
  "stream", "bitmap", "hyperloglog", "geo",
]);

export type ColumnMapping = SharedColumnMapping<RedisType>;
export type TableMapping = SharedTableMapping<RedisType>;

export function canonicalRedisType(rawType: string): RedisType {
  return canonicaliseTypeName(rawType, REDIS_ALIASES, REDIS_KNOWN_SET) as RedisType;
}

export function defaultStackType(t: RedisType): StackType {
  switch (t) {
    case "string": case "stream": case "bitmap":
      return "string";
    case "hash": case "json": case "list": case "set": case "sorted_set":
    case "geo":
      return "object";
    case "hyperloglog":
      return "number";  // exposed as approximate-cardinality numeric
    case "unknown":
      return "unknown";
    default: {
      const _ex: never = t;
      void _ex;
      return "unknown";
    }
  }
}

/**
 * validateRedisTableMapping — vendorTableFqn is the key pattern (e.g. "user:{id}").
 *
 * Key patterns can contain placeholders `{name}` substituted at runtime from
 * primary key values. Validates the pattern shape + ensures at least one
 * placeholder corresponds to the PK.
 */
export function validateRedisTableMapping(t: TableMapping): void {
  validateTableMappingShape(t, REDIS_KNOWN_SET as ReadonlySet<RedisType>);
  // Key pattern: letters/digits/colon (namespace separator)/underscore/hyphen/dot + {name} placeholders
  if (!/^[a-z0-9_:.{}|/-]+$/.test(t.vendorTableFqn)) {
    throw new Error(`Redis vendorTableFqn (key pattern) must be lowercase letters/digits/colon/underscore + {placeholders}: got "${t.vendorTableFqn}".`);
  }
  // At least one placeholder for PK substitution
  const placeholders = t.vendorTableFqn.match(/\{([a-z_][a-z0-9_]*)\}/g);
  if (!placeholders || placeholders.length === 0) {
    throw new Error(`Redis vendorTableFqn must contain at least one {placeholder} for PK substitution: got "${t.vendorTableFqn}".`);
  }
}

/**
 * substituteKeyPattern — expand "{id}" placeholders in a key pattern with PK values.
 */
export function substituteKeyPattern(pattern: string, pkValues: Record<string, unknown>): string {
  return pattern.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_, name) => {
    if (!(name in pkValues)) {
      throw new Error(`substituteKeyPattern: placeholder "{${name}}" has no value in pkValues`);
    }
    return String(pkValues[name]);
  });
}

export function redisRowToStackDocument(
  row: Record<string, string | null>, mapping: TableMapping,
): Record<string, unknown> {
  return mapRowToDocument(row, mapping, defaultStackType);
}

export function stackDocumentToRedisRow(
  doc: Record<string, unknown>, mapping: TableMapping,
): Record<string, string | null> {
  return mapDocumentToRow(doc, mapping, defaultStackType);
}
