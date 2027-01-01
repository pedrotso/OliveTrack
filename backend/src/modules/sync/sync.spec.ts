import type { SyncPushOperation } from "@app/shared";
import { describe, expect, it } from "vitest";
import { fingerprint, orderByDependencies } from "./sync.service";

const operation = (operationId: string, dependsOn: string[] = [], payload = {}) =>
  ({ operationId, dependsOn, payload }) as unknown as SyncPushOperation;

describe("Synchronisation helpers", () => {
  it("puts dependencies first and keeps the order of the rest", () => {
    const ordered = orderByDependencies([operation("b", ["a"]), operation("a"), operation("c")]);
    expect(ordered.map((item) => item.operationId)).toEqual(["a", "b", "c"]);
  });

  it("does not loop on circular dependencies", () => {
    expect(orderByDependencies([operation("a", ["b"]), operation("b", ["a"])])).toHaveLength(2);
  });

  it("ignores key order but notices different content", () => {
    expect(fingerprint(operation("a", [], { x: 1, y: 2 }))).toBe(fingerprint(operation("a", [], { y: 2, x: 1 })));
    expect(fingerprint(operation("a", [], { x: 1 }))).not.toBe(fingerprint(operation("a", [], { x: 2 })));
  });
});
