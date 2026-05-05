import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ImpactTable } from "../components/configure/ImpactTable";
import type { AlternativeImpact } from "../lib/predicate-delta";
import type { PredicateDefinition } from "../lib/types";

const enumPred: PredicateDefinition = {
  key: "deployment_mode",
  type: "enum",
  allowed_values: ["same_process", "sandbox", "external"],
  scope: "node",
  applies_to_object_type_ids: ["agent"],
};

describe("ImpactTable", () => {
  it("renders one row per alternative not equal to current value", () => {
    const impacts: AlternativeImpact[] = [
      {
        predicateKey: "deployment_mode",
        alternativeValue: "same_process",
        threatsAdded: [{ id: "t1", title: "Tool Misuse", risk: "high" }],
        threatsRemoved: [],
        controlsAdded: [],
        controlsRemoved: [{ id: "c1", title: "Sandbox Enforcement" }],
      },
      {
        predicateKey: "deployment_mode",
        alternativeValue: "sandbox",
        threatsAdded: [],
        threatsRemoved: [],
        controlsAdded: [],
        controlsRemoved: [],
      },
    ];

    render(
      <ImpactTable
        predicate={enumPred}
        currentValue="sandbox"
        impacts={impacts}
        onPickValue={() => {}}
      />
    );

    expect(screen.getByText("Tool Misuse")).toBeInTheDocument();
    expect(screen.getByText("Sandbox Enforcement")).toBeInTheDocument();
    // Current value row ("sandbox") is not rendered as an alternative
    expect(screen.queryByRole("button", { name: /^sandbox$/i })).not.toBeInTheDocument();
  });

  it("renders 'Влияния нет' when all alternatives have empty diffs", () => {
    const impacts: AlternativeImpact[] = [
      {
        predicateKey: "deployment_mode",
        alternativeValue: "same_process",
        threatsAdded: [],
        threatsRemoved: [],
        controlsAdded: [],
        controlsRemoved: [],
      },
    ];

    render(
      <ImpactTable
        predicate={enumPred}
        currentValue="sandbox"
        impacts={impacts}
        onPickValue={() => {}}
      />
    );

    expect(screen.getByText("Влияния нет")).toBeInTheDocument();
  });

  it("renders nothing when impacts is null (still computing)", () => {
    const { container } = render(
      <ImpactTable
        predicate={enumPred}
        currentValue="sandbox"
        impacts={null}
        onPickValue={() => {}}
      />
    );

    expect(container.firstChild).toBeNull();
  });
});
