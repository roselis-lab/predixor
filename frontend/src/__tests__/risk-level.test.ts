import { describe, it, expect } from "vitest";
import { getRiskLevel } from "../lib/risk-level";
import type { Threat } from "../lib/types";

describe("getRiskLevel", () => {
  it("returns 'medium' as default placeholder", () => {
    const threat = {
      threat_id: "test",
      title: "Test",
      description: "",
      cases: [],
      source_model: "test",
    } as Threat;
    expect(getRiskLevel(threat)).toBe("medium");
  });
});
