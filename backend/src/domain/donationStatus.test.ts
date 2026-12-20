import { describe, expect, it } from "vitest";
import { assertTransition, canTransition, IllegalTransitionError } from "./donationStatus.js";

describe("donation status workflow", () => {
  it("allows the happy path", () => {
    const path = [
      "available",
      "requested",
      "approved",
      "assigned",
      "picked_up",
      "delivered",
    ] as const;
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
    }
  });

  it("allows cancellation before pickup", () => {
    for (const s of ["available", "requested", "approved", "assigned"] as const) {
      expect(canTransition(s, "cancelled")).toBe(true);
    }
  });

  it("sends a declined pickup back to approved, but not once it is picked up", () => {
    expect(canTransition("assigned", "approved")).toBe(true);
    expect(canTransition("picked_up", "approved")).toBe(false);
  });

  it("only available donations can expire", () => {
    expect(canTransition("available", "expired")).toBe(true);
    expect(canTransition("approved", "expired")).toBe(false);
  });

  it("rejects skipping steps and leaving terminal states", () => {
    expect(canTransition("available", "approved")).toBe(false);
    expect(canTransition("picked_up", "cancelled")).toBe(false);
    expect(canTransition("delivered", "available")).toBe(false);
    expect(() => assertTransition("delivered", "available")).toThrow(IllegalTransitionError);
  });
});
