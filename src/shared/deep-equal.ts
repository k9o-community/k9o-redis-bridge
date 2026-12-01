// Copy of @k9o-ext/bridge-shared 1.2.3 at b7f579e (one source). Do not edit here.
/**
 * deepEqual — small structural-equality helper for JSON-shaped values.
 *
 * Adequate for CDC delta comparison + backup-snapshot integrity checks; not a
 * full deep-equality library. Handles primitives + arrays + plain objects.
 * Cyclic references not supported (will recurse infinitely — JSON-shaped values
 * don't have cycles by construction).
 *
 * Lifted verbatim from k9o-postgres-bridge (cdc.ts) for shared
 * consumption across all Pattern I Bridge extensions.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bObj, k)) return false;
    if (!deepEqual(aObj[k], bObj[k])) return false;
  }
  return true;
}
