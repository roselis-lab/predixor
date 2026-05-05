import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ControlTrace } from "../components/controls/ControlTrace";
import type { TraceEntry } from "../lib/control-trace";
import type { PredicateDefinition } from "../lib/types";

const entries: TraceEntry[] = [
  {
    nodeId: "n1",
    nodeName: "Copilot Agent",
    predicateKey: "agent_runs_in_sandbox",
    currentValue: false,
    threatId: "t1",
    caseId: "t1::case-1",
    threatTitle: "Sandbox Escape",
    controlId: "ctrl-sandbox",
    targetKind: "node",
  },
];

const predicates: PredicateDefinition[] = [
  {
    key: "agent_runs_in_sandbox",
    title: "Agent runs in sandbox",
    type: "boolean",
    scope: "node",
  },
];

describe("ControlTrace", () => {
  it("renders a line per entry with node, predicate label and threat names", () => {
    render(
      <MemoryRouter>
        <ControlTrace
          entries={entries}
          suggestedValueByEntry={{}}
          predicates={predicates}
          onPickValue={() => {}}
        />
      </MemoryRouter>
    );
    expect(screen.getByText("Copilot Agent")).toBeInTheDocument();
    expect(screen.getByText("Agent runs in sandbox")).toBeInTheDocument();
    expect(screen.getByText("Sandbox Escape")).toBeInTheDocument();
  });

  it("calls onPickValue with the entry's suggested value when change-to button clicked", () => {
    const onPickValue = vi.fn();
    render(
      <MemoryRouter>
        <ControlTrace
          entries={entries}
          suggestedValueByEntry={{ "n1::agent_runs_in_sandbox::t1": true }}
          predicates={predicates}
          onPickValue={onPickValue}
        />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onPickValue).toHaveBeenCalledWith(entries[0], true);
  });
});
