import { describe, expect, test } from "bun:test";
import {
  resolveConflict,
  withRegisteredPolicy,
  ExplicitMergeUnsupportedError,
  UnknownConflictStrategyError,
  type RegisteredConflictPolicy,
  type WriteBackRequest,
} from "../../src/shared/writer-conflict.ts";

const baseReq: WriteBackRequest = {
  op: "update",
  vendorTargetFqn: "public.users",
  document: { id: 1, name: "Alice", updated_at: 2000 },
  primaryKeyValues: { id: 1 },
  vendorPreImage: { id: 1, name: "Alice0", updated_at: 1000 },
  actorRole: "PROJECT_END_USER",
  endUserId: "user-42",
};

describe("resolveConflict — last_write_wins", () => {
  test("proceeds with stack document", () => {
    const r = resolveConflict({ ...baseReq });
    expect(r.decision).toBe("proceed");
    expect(r.resolution).toBe("stack_won");
    expect(r.document).toEqual(baseReq.document);
  });

  test("explicit last_write_wins same outcome", () => {
    const r = resolveConflict({
      ...baseReq,
      policy: { bridgeId: "b1", vendorTargetFqn: "public.users", strategy: "last_write_wins" },
    });
    expect(r.decision).toBe("proceed");
    expect(r.resolution).toBe("stack_won");
  });
});

describe("resolveConflict — vector_clock", () => {
  test("stack wins when stackTs > vendorTs", () => {
    const r = resolveConflict({
      ...baseReq,
      policy: {
        bridgeId: "b1",
        vendorTargetFqn: "public.users",
        strategy: "vector_clock",
        stackTsField: "updated_at",
        vendorTsField: "updated_at",
      },
    });
    expect(r.decision).toBe("proceed");
    expect(r.resolution).toBe("stack_won");
  });

  test("vendor wins on tie (convergent at vendor)", () => {
    const r = resolveConflict({
      ...baseReq,
      document: { ...baseReq.document, updated_at: 1000 },
      policy: {
        bridgeId: "b1",
        vendorTargetFqn: "public.users",
        strategy: "vector_clock",
        stackTsField: "updated_at",
        vendorTsField: "updated_at",
      },
    });
    expect(r.decision).toBe("skip");
    expect(r.resolution).toBe("vendor_won");
  });

  test("skip when policy missing field hints", () => {
    const r = resolveConflict({
      ...baseReq,
      policy: { bridgeId: "b1", vendorTargetFqn: "public.users", strategy: "vector_clock" },
    });
    expect(r.decision).toBe("skip");
    expect(r.reason).toMatch(/missing/);
  });

  test("skip when timestamps unparseable", () => {
    const r = resolveConflict({
      ...baseReq,
      document: { id: 1, updated_at: "garbage" },
      vendorPreImage: { id: 1, updated_at: null },
      policy: {
        bridgeId: "b1",
        vendorTargetFqn: "public.users",
        strategy: "vector_clock",
        stackTsField: "updated_at",
        vendorTsField: "updated_at",
      },
    });
    expect(r.decision).toBe("skip");
    expect(r.reason).toMatch(/cannot parse/);
  });
});

describe("resolveConflict — edge cases", () => {
  test("no pre-image always proceeds", () => {
    const r = resolveConflict({ ...baseReq, vendorPreImage: null });
    expect(r.decision).toBe("proceed");
    expect(r.resolution).toBe("no_conflict");
  });

  test("explicit_merge is refused with a typed error, not run as last_write_wins", () => {
    const req: WriteBackRequest = {
      ...baseReq,
      policy: { bridgeId: "b1", vendorTargetFqn: "public.users", strategy: "explicit_merge" },
    };
    expect(() => resolveConflict(req)).toThrow(ExplicitMergeUnsupportedError);
    // Also refused when there is no pre-image to conflict with.
    expect(() => resolveConflict({ ...req, vendorPreImage: null })).toThrow(ExplicitMergeUnsupportedError);
  });
});

describe("withRegisteredPolicy", () => {
  const vc: RegisteredConflictPolicy = { strategy: "vector_clock", stackTsField: "ts", vendorTsField: "ts" };
  const reg = new Map<string, RegisteredConflictPolicy>([["public.users", vc]]);

  test("applies the policy registered for the target", () => {
    const req: WriteBackRequest = {
      ...baseReq,
      document: { ts: 100 },
      vendorPreImage: { ts: 200 },
    };
    // Without the registry the request defaults to last_write_wins and proceeds.
    expect(resolveConflict(req).decision).toBe("proceed");
    const r = resolveConflict(withRegisteredPolicy("b1", reg, req));
    expect(r.decision).toBe("skip");
    expect(r.resolution).toBe("vendor_won");
  });

  test("a policy on the request wins over the registered one", () => {
    const req: WriteBackRequest = {
      ...baseReq,
      policy: { bridgeId: "b1", vendorTargetFqn: "public.users", strategy: "last_write_wins" },
      document: { ts: 100 },
      vendorPreImage: { ts: 200 },
    };
    expect(withRegisteredPolicy("b1", reg, req)).toBe(req);
  });

  test("no registered policy leaves the request unchanged", () => {
    const req: WriteBackRequest = { ...baseReq, vendorTargetFqn: "public.other" };
    expect(withRegisteredPolicy("b1", reg, req)).toBe(req);
  });

  test("an unknown registered strategy is refused", () => {
    const bad = new Map<string, RegisteredConflictPolicy>([["public.users", { strategy: "newest" }]]);
    expect(() => withRegisteredPolicy("b1", bad, { ...baseReq })).toThrow(
      UnknownConflictStrategyError,
    );
  });

  test("a registered explicit_merge reaches the refusal", () => {
    const m = new Map<string, RegisteredConflictPolicy>([["public.users", { strategy: "explicit_merge" }]]);
    expect(() => resolveConflict(withRegisteredPolicy("b1", m, { ...baseReq }))).toThrow(
      ExplicitMergeUnsupportedError,
    );
  });
});
