import { describe, expect, test } from "bun:test";
import { deepEqual } from "../../src/shared/deep-equal.ts";

describe("deepEqual — primitives", () => {
  test("identity holds for same value", () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual("a", "a")).toBe(true);
    expect(deepEqual(true, true)).toBe(true);
    expect(deepEqual(null, null)).toBe(true);
  });

  test("type mismatch returns false", () => {
    expect(deepEqual(1, "1")).toBe(false);
    expect(deepEqual(null, undefined)).toBe(false);
    expect(deepEqual(0, false)).toBe(false);
    expect(deepEqual(null, 0)).toBe(false);
  });
});

describe("deepEqual — arrays", () => {
  test("same-content arrays match", () => {
    expect(deepEqual([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(deepEqual([], [])).toBe(true);
    expect(deepEqual([[1], [2]], [[1], [2]])).toBe(true);
  });

  test("differing length or contents fail", () => {
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(deepEqual([1, 2, 3], [1, 3, 2])).toBe(false);
    expect(deepEqual([1], "1")).toBe(false);
  });
});

describe("deepEqual — objects", () => {
  test("same-shape objects match (any key order)", () => {
    expect(deepEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(deepEqual({}, {})).toBe(true);
    expect(deepEqual({ nested: { x: [1, 2] } }, { nested: { x: [1, 2] } })).toBe(true);
  });

  test("differing keys or values fail", () => {
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(deepEqual({ a: 1 }, { b: 1 })).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual({ nested: { x: 1 } }, { nested: { x: 2 } })).toBe(false);
  });
});
