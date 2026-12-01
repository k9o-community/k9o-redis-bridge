// Copy of @k9o-ext/bridge-shared 1.2.3 at b7f579e (one source). Do not edit here.
/**
 * schema-mapper-helpers — vendor-agnostic schema-mapping primitives.
 *
 * Pattern I Bridges all need a bidirectional schema mapper:
 *   vendor column → K9O Stack field (forward, for CDC consumption)
 *   K9O Stack field → vendor column (reverse, for write-back)
 *
 * The exact type set varies per vendor (Postgres has jsonb + uuid + timestamptz;
 * MSSQL has datetime2 + nvarchar; Mongo has BSON types). This module supplies
 * the generic mapping shapes + validators + the canonical-name normaliser
 * pattern (e.g. Postgres "int4" → "integer"; MSSQL "tinyint" preserved). Each
 * vendor Bridge supplies its own typed `TVendorType` union + alias table.
 */

/** K9O Stack-side scalar type the value coerces into. */
export type StackType = "number" | "string" | "boolean" | "object" | "unknown";

/**
 * Column-level mapping rule, parameterised by the vendor's type union.
 *
 * Usage from a vendor Bridge:
 *   type PgColumnMapping = ColumnMapping<PostgresType>;
 */
export type ColumnMapping<TVendorType extends string = string> = {
  /** Vendor column name (lowercase, identifier-safe by convention) */
  vendorColumn: string;
  /** Vendor type (one of the vendor's canonical type tokens) */
  vendorType: TVendorType;
  /** K9O field name (may differ from vendorColumn via rename rule) */
  k9oField: string;
  /** Whether the column is nullable on the vendor side */
  nullable: boolean;
  /** Optional per-column override of the type coercion behaviour */
  coerceOverride?: StackType;
};

/** Table-level mapping, parameterised by the vendor's type union. */
export type TableMapping<TVendorType extends string = string> = {
  bridgeId: string;
  collectionSlug: string;
  /** Fully-qualified vendor table/collection identifier (vendor-specific shape) */
  vendorTableFqn: string;
  columns: ColumnMapping<TVendorType>[];
  /** Primary key column(s) — used for write-back conflict detection */
  primaryKey: readonly string[];
};

/**
 * canonicaliseTypeName — collapse vendor-type variants to a canonical token.
 *
 * Pattern: vendor returns variants like "character varying" or "int4" or
 * "timestamp(6) with time zone" from system catalog queries; normalise by:
 *   1. lowercasing + trimming
 *   2. stripping parameter suffixes ("numeric(10,2)" → "numeric")
 *   3. applying alias table ("int4" → "integer")
 *   4. checking known-type set; return "unknown" if not in set
 */
export function canonicaliseTypeName(
  raw: string,
  aliases: Readonly<Record<string, string>>,
  knownTypes: ReadonlySet<string>,
): string {
  const lower = raw.toLowerCase().trim();
  const stripped = lower.split("(")[0]?.trim() ?? lower;
  if (aliases[stripped]) return aliases[stripped];
  return knownTypes.has(stripped) ? stripped : "unknown";
}

/**
 * Max length for a control-plane-minted identifier, per the platform's
 * `identifier` profile (`[a-z0-9]([a-z0-9._-]*[a-z0-9])?`, <=63). vendorColumn
 * and k9oField are both platform-minted labels derived from customer schema
 * metadata (column/field names), not customer data-plane values, so they're
 * in scope for the bound. Without it, two distinct long external column
 * names can silently collide post-truncation (e.g. Postgres's own
 * NAMEDATALEN=63 cut) — a correctness risk, not just a hygiene one.
 */
const MAX_IDENTIFIER_LENGTH = 63;

/**
 * validateColumnMappingShape — generic defensive validation.
 *
 * Asserts vendorColumn matches lowercase-identifier convention + k9oField
 * matches generic-identifier convention + both are <=63 chars (the
 * `identifier` profile length bound) + vendorType is in knownTypes (not
 * the "unknown" sentinel).
 *
 * Bridges may extend with vendor-specific rules on top of this, but should
 * call this rather than re-deriving the identifier check independently —
 * a hand-rolled duplicate is exactly the drift the shared bound exists to close off.
 */
export function validateColumnMappingShape<T extends string>(
  c: ColumnMapping<T>,
  knownTypes: ReadonlySet<T>,
): void {
  if (!c.vendorColumn) throw new Error("vendorColumn is empty.");
  if (!/^[a-z_][a-z0-9_]*$/.test(c.vendorColumn)) {
    throw new Error(`vendorColumn must be lowercase letters/digits/underscore: got "${c.vendorColumn}".`);
  }
  if (c.vendorColumn.length > MAX_IDENTIFIER_LENGTH) {
    throw new Error(`vendorColumn exceeds ${MAX_IDENTIFIER_LENGTH} chars: got "${c.vendorColumn}" (${c.vendorColumn.length}).`);
  }
  if (!c.k9oField) throw new Error("k9oField is empty.");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(c.k9oField)) {
    throw new Error(`k9oField must be valid identifier: got "${c.k9oField}".`);
  }
  if (c.k9oField.length > MAX_IDENTIFIER_LENGTH) {
    throw new Error(`k9oField exceeds ${MAX_IDENTIFIER_LENGTH} chars: got "${c.k9oField}" (${c.k9oField.length}).`);
  }
  if ((c.vendorType as string) === "unknown") {
    throw new Error(`vendorColumn "${c.vendorColumn}" has type "unknown" — not supported.`);
  }
  if (!knownTypes.has(c.vendorType)) {
    throw new Error(`vendorColumn "${c.vendorColumn}" has unknown type "${String(c.vendorType)}".`);
  }
}

/**
 * validateTableMappingShape — generic table-level validation.
 *
 * Asserts non-empty columns + non-empty primary key + every PK column appears
 * in the column list + non-empty bridgeId/collectionSlug/vendorTableFqn. The
 * vendorTableFqn shape is vendor-specific (Postgres "schema.table" vs Mongo
 * "db.collection" vs Snowflake "db.schema.table"); validate that pattern at
 * the vendor side, not here.
 */
export function validateTableMappingShape<T extends string>(
  t: TableMapping<T>,
  knownTypes: ReadonlySet<T>,
): void {
  if (!t.bridgeId) throw new Error("bridgeId is empty.");
  if (!t.collectionSlug) throw new Error("collectionSlug is empty.");
  if (!t.vendorTableFqn) throw new Error("vendorTableFqn is empty.");
  if (t.columns.length === 0) throw new Error("columns must be non-empty.");
  if (t.primaryKey.length === 0) throw new Error("primaryKey must be non-empty.");

  for (const c of t.columns) validateColumnMappingShape(c, knownTypes);

  const colSet = new Set(t.columns.map(c => c.vendorColumn));
  for (const pk of t.primaryKey) {
    if (!colSet.has(pk)) throw new Error(`primaryKey "${pk}" missing from columns list.`);
  }
}

/**
 * coerceRawValueToStack — generic raw-string → typed-value coercion driven by
 * a StackType.
 *
 * Most SQL vendors deliver column values as strings via their wire protocols
 * (libpq, ODBC, etc.). This helper covers the basic StackType cases. Vendor
 * Bridges that need richer coercion (e.g. Postgres bytea base64-encoding,
 * Mongo BSON Binary decoding) should wrap this with vendor-specific pre-pass.
 *
 * Null in → null out, regardless of stackType.
 */
export function coerceRawValueToStack(rawValue: string | null, stackType: StackType): unknown {
  if (rawValue === null) return null;
  switch (stackType) {
    case "number":
      return Number(rawValue);
    case "boolean":
      // Most SQL boolean wire forms: "t"/"f", "true"/"false", "0"/"1"
      return rawValue === "t" || rawValue === "true" || rawValue === "1";
    case "object":
      try {
        return JSON.parse(rawValue);
      } catch {
        throw new Error(`coerceRawValueToStack: JSON parse failed: ${rawValue.slice(0, 80)}`);
      }
    case "string":
    case "unknown":
    default:
      return rawValue;
  }
}

/**
 * coerceStackValueToRaw — inverse: K9O Stack value → vendor wire-format string.
 *
 * Throws on type-mismatch (e.g. number column receiving non-numeric string).
 * Vendor Bridges may pre-process for special encodings (bytea hex, jsonb
 * compaction).
 */
export function coerceStackValueToRaw(stackValue: unknown, stackType: StackType): string | null {
  if (stackValue === null || stackValue === undefined) return null;
  switch (stackType) {
    case "number":
      if (typeof stackValue !== "number" || !Number.isFinite(stackValue)) {
        // Numeric/decimal preserved as string — accept string input verbatim
        if (typeof stackValue === "string" && /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(stackValue)) return stackValue;
        throw new Error(`coerceStackValueToRaw: expected number, got ${typeof stackValue}`);
      }
      return String(stackValue);
    case "boolean":
      if (typeof stackValue !== "boolean") {
        throw new Error(`coerceStackValueToRaw: expected boolean, got ${typeof stackValue}`);
      }
      return stackValue ? "t" : "f";
    case "object":
      return JSON.stringify(stackValue);
    case "string":
    case "unknown":
    default:
      return String(stackValue);
  }
}

/**
 * mapRowToDocument — generic vendor-row → K9O-document conversion.
 *
 * Reads vendor columns from the row map per the mapping; emits the K9O field
 * names. Unmapped vendor columns are dropped silently (schema-evolution
 * detection happens separately).
 *
 * The caller supplies a per-column StackType resolver because the vendor
 * defaults vary per vendor (e.g. Postgres numeric → string vs MSSQL decimal
 * → string).
 */
export function mapRowToDocument<T extends string>(
  row: Record<string, string | null>,
  mapping: TableMapping<T>,
  resolveStackType: (vendorType: T) => StackType,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of mapping.columns) {
    if (col.vendorColumn in row) {
      const stackType = col.coerceOverride ?? resolveStackType(col.vendorType);
      out[col.k9oField] = coerceRawValueToStack(row[col.vendorColumn] ?? null, stackType);
    }
  }
  return out;
}

/**
 * mapDocumentToRow — generic K9O-document → vendor-row conversion.
 */
export function mapDocumentToRow<T extends string>(
  doc: Record<string, unknown>,
  mapping: TableMapping<T>,
  resolveStackType: (vendorType: T) => StackType,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const col of mapping.columns) {
    if (col.k9oField in doc) {
      const stackType = col.coerceOverride ?? resolveStackType(col.vendorType);
      out[col.vendorColumn] = coerceStackValueToRaw(doc[col.k9oField], stackType);
    }
  }
  return out;
}
